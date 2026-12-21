"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { secretCode } from "@/features/appointments/book";
import { sessionsOn } from "@/features/appointments/queries";
import { SESSIONS } from "@/features/appointments/status";
import { getSettings } from "@/features/billing/queries";
import { parseMoney } from "@/features/billing/money";
import { tenDigits } from "@/features/crm/rules";
import { writeAudit } from "@/lib/audit";
import { addDays, dayToDb, dbToDay, isDay, today } from "@/lib/dates";
import { db } from "@/lib/db";
import { requireModule, requireSignedIn } from "@/lib/session";
import { siteUrl } from "@/lib/site";
import { createOrder, gatewayReady } from "./cashfree";
import { confirmBookingInTx } from "./confirm";
import { ensureRoom, joinUrl, videoReady } from "./daily";
import {
  BOOK_DAYS_AHEAD, DESK_ROLES, isUpiId, isUtr, MAX_UNPAID_PER_PHONE, SETTINGS_ROLES, UNPAID_HOURS,
  type RxItem,
} from "./rules";

export type ConsultState = { error?: string; success?: string; code?: string; values?: Record<string, string> } | undefined;

const id = z.string().min(1).max(60);
const text = (max: number) => z.string().trim().max(max, `Keep this under ${max} characters.`);

/* ─────────────────────────── Video call joining ─────────────────────────── */

/** Opens the Daily.co room for a doctor or admin. */
export async function joinAsDoctor(_: ConsultState, form: FormData): Promise<ConsultState> {
  const user = await requireModule("appointments", ["ADMIN", "DOCTOR"]);
  if (!videoReady()) return { error: "Video calls are not set up yet. Add DAILY_API_KEY and DAILY_DOMAIN to .env." };
  const appointmentId = String(form.get("appointmentId") ?? "");
  const visit = await db.appointment.findFirst({
    where: {
      id: appointmentId,
      mode: "ONLINE",
      ...(user.role === "DOCTOR" && { doctorId: user.id }),
    },
    select: { id: true, date: true, status: true, videoRoom: true },
  });
  if (!visit) return { error: "This online appointment could not be found." };
  if (visit.status === "CANCELLED") return { error: "This appointment is cancelled." };

  const day = dbToDay(visit.date);
  let url: string;
  try {
    const room = await ensureRoom(visit.id, day);
    if (visit.videoRoom !== room) {
      await db.appointment.update({ where: { id: visit.id }, data: { videoRoom: room } });
    }
    url = await joinUrl(room, day, { name: user.name, doctor: true });
  } catch (error) {
    return { error: error instanceof Error ? error.message : "The video call could not be started." };
  }
  redirect(url);
}

/** Opens the Daily.co room for a patient using their secret join code. */
export async function joinAsPatient(_: ConsultState, form: FormData): Promise<ConsultState> {
  if (!videoReady()) return { error: "Video calls are not available right now. Please call the hospital." };
  const code = String(form.get("code") ?? "").trim();
  if (!code) return { error: "This link is not valid." };
  const visit = await db.appointment.findFirst({
    where: { joinCode: code, mode: "ONLINE" },
    select: { id: true, date: true, status: true, videoRoom: true, patient: { select: { name: true } } },
  });
  if (!visit) return { error: "This consultation link could not be found." };
  if (visit.status === "CANCELLED") return { error: "This appointment has been cancelled." };

  const day = dbToDay(visit.date);
  let url: string;
  try {
    const room = await ensureRoom(visit.id, day);
    if (visit.videoRoom !== room) {
      await db.appointment.update({ where: { id: visit.id }, data: { videoRoom: room } });
    }
    url = await joinUrl(room, day, { name: visit.patient.name, doctor: false });
  } catch (error) {
    return { error: error instanceof Error ? error.message : "The video call could not be opened. Please try again." };
  }
  redirect(url);
}

/* ────────────────────────── Public online booking ───────────────────────── */

const publicBookingSchema = z.object({
  doctorId: id,
  date: z.string().refine(isDay, "Choose a valid date."),
  session: z.enum(SESSIONS, "Choose a session."),
  name: text(100).min(2, "Enter the patient's name."),
  phone: z.string().transform((value, ctx) => {
    const phone = tenDigits(value);
    if (!phone) ctx.addIssue({ code: "custom", message: "Enter a 10-digit mobile number." });
    return phone ?? "";
  }),
  gender: z.enum(["MALE", "FEMALE", "OTHER"], "Choose a gender."),
  age: z.coerce.number("Enter the age.").int("Enter a whole number for age.").min(0, "Enter a valid age.").max(120, "Enter a valid age."),
  reason: text(200),
});

export async function createOnlineBooking(_: ConsultState, form: FormData): Promise<ConsultState> {
  const settings = await getSettings();
  if (!settings.onlineEnabled) return { error: "Online booking is currently closed." };

  const raw = Object.fromEntries(form) as Record<string, string>;
  const parsed = publicBookingSchema.safeParse({ reason: "", ...raw });
  if (!parsed.success) return { error: parsed.error.issues[0].message, values: raw };
  const data = parsed.data;

  const now = today();
  if (data.date < now || data.date > addDays(now, BOOK_DAYS_AHEAD)) {
    return { error: `Choose a date between today and ${BOOK_DAYS_AHEAD} days from now.`, values: raw };
  }

  const doctor = await db.user.findFirst({
    where: { id: data.doctorId, role: "DOCTOR", active: true, onlineConsult: true },
    select: { id: true },
  });
  if (!doctor) return { error: "This doctor is not taking online consultations.", values: raw };

  const avail = await sessionsOn(doctor.id, data.date);
  const slot = avail.sessions.find((s) => s.session === data.session);
  if (!slot || slot.booked >= slot.maxPatients) {
    return { error: "That session is full or unavailable. Choose another session.", values: raw };
  }

  const cutoff = new Date(Date.now() - UNPAID_HOURS * 60 * 60 * 1000);
  const unpaidCount = await db.onlineBooking.count({
    where: { phone: data.phone, status: "AWAITING_PAYMENT", createdAt: { gte: cutoff } },
  });
  if (unpaidCount >= MAX_UNPAID_PER_PHONE) {
    return { error: "You already have unpaid bookings. Please complete or wait for one to expire before booking again.", values: raw };
  }

  const code = secretCode();
  await db.onlineBooking.create({
    data: {
      code,
      name: data.name,
      phone: data.phone,
      gender: data.gender,
      age: data.age,
      reason: data.reason || null,
      doctorId: data.doctorId,
      date: dayToDb(data.date),
      session: data.session,
      feePaise: settings.onlineFeePaise,
      status: "AWAITING_PAYMENT",
    },
  });
  redirect(`/book/${code}`);
}

export async function confirmFreeBooking(_: ConsultState, form: FormData): Promise<ConsultState> {
  const code = String(form.get("code") ?? "").trim();
  const booking = await db.onlineBooking.findUnique({ where: { code } });
  if (!booking) return { error: "This booking could not be found." };
  if (booking.feePaise !== 0) return { error: "This booking requires payment." };
  if (booking.status === "CONFIRMED") return { success: "Already confirmed." };
  if (booking.status === "CANCELLED") return { error: "This booking has been cancelled." };

  const result = await db.$transaction((tx) =>
    confirmBookingInTx(tx, { bookingId: booking.id, payBy: "FREE", staffUserId: null }),
  );
  if ("error" in result) return { error: result.error };
  revalidatePath(`/book/${code}`);
  revalidatePath("/consultation", "layout");
  revalidatePath("/appointments", "layout");
  return { success: "Your consultation is confirmed." };
}

export async function submitUpiReference(_: ConsultState, form: FormData): Promise<ConsultState> {
  const code = String(form.get("code") ?? "").trim();
  const ref = String(form.get("upiReference") ?? "").replace(/\s+/g, "");
  if (!isUtr(ref)) return { error: "Enter the 12-digit UPI reference (UTR) number from your payment app." };

  const booking = await db.onlineBooking.findUnique({ where: { code } });
  if (!booking) return { error: "This booking could not be found." };
  if (booking.status === "CONFIRMED") return { success: "Already confirmed." };
  if (booking.status === "CANCELLED") return { error: "This booking has been cancelled." };

  await db.onlineBooking.update({
    where: { id: booking.id },
    data: { status: "CHECKING_PAYMENT", payBy: "UPI", upiReference: ref, problem: null },
  });
  revalidatePath(`/book/${code}`);
  revalidatePath("/consultation", "layout");
  return { success: "Submitted. The hospital desk will verify your payment and confirm your slot shortly." };
}

export async function startGatewayPayment(_: ConsultState, form: FormData): Promise<ConsultState> {
  if (!gatewayReady()) return { error: "Online payment gateway is not configured." };
  const code = String(form.get("code") ?? "").trim();
  const booking = await db.onlineBooking.findUnique({ where: { code } });
  if (!booking) return { error: "This booking could not be found." };
  if (booking.status === "CONFIRMED") return { success: "Already confirmed." };
  if (booking.status === "CANCELLED") return { error: "This booking has been cancelled." };
  if (booking.feePaise <= 0) return { error: "No payment is needed for this booking." };

  const orderId = booking.gatewayOrderId ?? `vh_${booking.id}_${Date.now()}`;
  const origin = await siteUrl();
  try {
    const order = await createOrder({
      orderId,
      paise: booking.feePaise,
      customer: { id: booking.phone, name: booking.name, phone: booking.phone },
      returnUrl: `${origin}/book/${code}?order_id=${encodeURIComponent(orderId)}`,
      note: "Online video consultation",
    });
    if (!booking.gatewayOrderId) {
      await db.onlineBooking.update({
        where: { id: booking.id },
        data: { gatewayOrderId: orderId, payBy: "GATEWAY" },
      });
    }
    if (!order.payment_session_id) return { error: "Payment session could not be created. Try UPI or call the hospital." };
    // Redirect to Cashfree hosted checkout when available, otherwise return session notice.
    redirect(`https://payments${process.env.CASHFREE_ENV === "production" ? "" : "-test"}.cashfree.com/links?session=${encodeURIComponent(order.payment_session_id)}`);
  } catch (error) {
    if (error && typeof error === "object" && "digest" in error && String((error as { digest?: string }).digest).startsWith("NEXT_REDIRECT")) {
      throw error;
    }
    return { error: error instanceof Error ? error.message : "Could not start online payment." };
  }
}

/* ────────────────────── Staff booking confirmation ──────────────────────── */

async function requireDeskUser() {
  const user = await requireSignedIn();
  if (user.mustChangePassword) redirect("/account");
  if (!DESK_ROLES.includes(user.role)) redirect("/no-access");
  return user;
}

export async function confirmUpiBooking(_: ConsultState, form: FormData): Promise<ConsultState> {
  const user = await requireDeskUser();
  const bookingId = String(form.get("bookingId") ?? "");
  const reference = text(60).parse(String(form.get("reference") ?? ""));

  const result = await db.$transaction((tx) =>
    confirmBookingInTx(tx, {
      bookingId,
      payBy: "UPI",
      staffUserId: user.id,
      reference: reference || undefined,
    }),
  );
  if ("error" in result) return { error: result.error };
  revalidatePath("/consultation", "layout");
  revalidatePath("/appointments", "layout");
  revalidatePath("/billing", "layout");
  return { success: "Booking confirmed and appointment created." };
}

export async function flagBookingProblem(_: ConsultState, form: FormData): Promise<ConsultState> {
  const user = await requireDeskUser();
  const bookingId = String(form.get("bookingId") ?? "");
  const problem = text(300).min(3, "Write what needs to be checked.").safeParse(String(form.get("problem") ?? ""));
  if (!problem.success) return { error: problem.error.issues[0].message };

  const booking = await db.onlineBooking.findUnique({ where: { id: bookingId } });
  if (!booking || booking.status === "CONFIRMED" || booking.status === "CANCELLED") {
    return { error: "This booking can no longer be updated." };
  }

  await db.$transaction(async (tx) => {
    await tx.onlineBooking.update({
      where: { id: bookingId },
      data: { status: "AWAITING_PAYMENT", problem: problem.data },
    });
    await writeAudit(tx, {
      userId: user.id, action: "online-booking.problem", entity: "OnlineBooking", entityId: bookingId,
      details: { problem: problem.data },
    });
  });
  revalidatePath("/consultation", "layout");
  revalidatePath(`/book/${booking.code}`);
  return { success: "Note saved and shown to the patient." };
}

export async function cancelOnlineBooking(_: ConsultState, form: FormData): Promise<ConsultState> {
  const user = await requireDeskUser();
  const bookingId = String(form.get("bookingId") ?? "");
  const reason = text(200).min(3, "Enter why it is cancelled.").safeParse(String(form.get("reason") ?? ""));
  if (!reason.success) return { error: reason.error.issues[0].message };

  const booking = await db.onlineBooking.findUnique({ where: { id: bookingId } });
  if (!booking || booking.status === "CONFIRMED" || booking.status === "CANCELLED") {
    return { error: "This booking can no longer be cancelled." };
  }

  await db.$transaction(async (tx) => {
    await tx.onlineBooking.update({
      where: { id: bookingId },
      data: { status: "CANCELLED", problem: reason.data },
    });
    await writeAudit(tx, {
      userId: user.id, action: "online-booking.cancel", entity: "OnlineBooking", entityId: bookingId,
      details: { reason: reason.data },
    });
  });
  revalidatePath("/consultation", "layout");
  revalidatePath(`/book/${booking.code}`);
  return { success: "Booking cancelled." };
}

/* ──────────────────────────── Admin settings ────────────────────────────── */

export async function saveOnlineSettings(_: ConsultState, form: FormData): Promise<ConsultState> {
  const user = await requireModule("consultation", SETTINGS_ROLES);
  const onlineEnabled = form.get("onlineEnabled") === "yes";
  const feeText = String(form.get("onlineFee") ?? "0").trim();
  const feePaise = feeText === "" ? 0 : parseMoney(feeText);
  if (feePaise === null || feePaise < 0) return { error: "Enter a valid consultation fee in rupees." };

  const upiId = text(120).parse(String(form.get("upiId") ?? ""));
  if (upiId && !isUpiId(upiId)) return { error: "Enter a valid UPI ID, such as vigneshhospital@okicici." };
  const upiName = text(100).parse(String(form.get("upiName") ?? ""));

  await db.$transaction(async (tx) => {
    await tx.hospitalSettings.upsert({
      where: { id: 1 },
      create: { id: 1, onlineEnabled, onlineFeePaise: feePaise, upiId: upiId || null, upiName: upiName || null },
      update: { onlineEnabled, onlineFeePaise: feePaise, upiId: upiId || null, upiName: upiName || null },
    });
    await writeAudit(tx, {
      userId: user.id, action: "settings.online", entity: "HospitalSettings", entityId: "1",
      details: { onlineEnabled, onlineFeePaise: feePaise, upiId: upiId || null, upiName: upiName || null },
    });
  });
  revalidatePath("/consultation", "layout");
  revalidatePath("/book", "layout");
  return { success: "Online consultation settings saved." };
}

export async function toggleDoctorOnline(form: FormData) {
  const user = await requireModule("consultation", SETTINGS_ROLES);
  const doctorId = String(form.get("doctorId") ?? "");
  const enabled = form.get("enabled") === "yes";
  await db.$transaction(async (tx) => {
    await tx.user.updateMany({ where: { id: doctorId, role: "DOCTOR" }, data: { onlineConsult: enabled } });
    await writeAudit(tx, {
      userId: user.id, action: "doctor.online-toggle", entity: "User", entityId: doctorId,
      details: { onlineConsult: enabled },
    });
  });
  revalidatePath("/consultation", "layout");
  revalidatePath("/book", "layout");
}

/* ──────────────────────────── Prescriptions ─────────────────────────────── */

export async function savePrescription(_: ConsultState, form: FormData): Promise<ConsultState> {
  const user = await requireModule("appointments", ["DOCTOR"]);
  const appointmentId = String(form.get("appointmentId") ?? "");
  const visit = await db.appointment.findFirst({
    where: { id: appointmentId, doctorId: user.id, status: { in: ["IN_CONSULTATION", "DONE"] } },
    select: { id: true, prescription: { select: { code: true } } },
  });
  if (!visit) return { error: "Call the patient in before writing a prescription." };

  let rawItems: unknown = [];
  try {
    rawItems = JSON.parse(String(form.get("items") ?? "[]"));
  } catch {
    return { error: "The medicine list could not be read. Try again." };
  }

  const itemSchema = z.object({
    medicine: text(120),
    dose: text(60),
    timing: text(60),
    days: text(40),
    note: text(160),
  });
  const parsedItems = z.array(itemSchema).max(40, "Add at most 40 medicines.").safeParse(rawItems);
  if (!parsedItems.success) return { error: parsedItems.error.issues[0].message };
  const items: RxItem[] = parsedItems.data.filter((item) => item.medicine.length > 0);
  if (items.length === 0) return { error: "Add at least one medicine." };

  const advice = text(2000).parse(String(form.get("advice") ?? ""));
  const reviewRaw = String(form.get("reviewInDays") ?? "").trim();
  let reviewInDays: number | null = null;
  if (reviewRaw !== "") {
    const num = Number(reviewRaw);
    if (!Number.isInteger(num) || num < 1 || num > 365) {
      return { error: "Review days must be a whole number between 1 and 365." };
    }
    reviewInDays = num;
  }

  const code = visit.prescription?.code ?? secretCode();
  await db.$transaction(async (tx) => {
    await tx.prescription.upsert({
      where: { appointmentId: visit.id },
      create: { appointmentId: visit.id, code, items, advice: advice || null, reviewInDays, writtenById: user.id },
      update: { items, advice: advice || null, reviewInDays, writtenById: user.id },
    });
    await writeAudit(tx, {
      userId: user.id, action: "prescription.save", entity: "Prescription", entityId: visit.id,
      details: { count: items.length, reviewInDays },
    });
  });

  revalidatePath(`/appointments/${visit.id}`);
  revalidatePath(`/rx/${code}`);
  return { success: "Prescription saved.", code };
}
