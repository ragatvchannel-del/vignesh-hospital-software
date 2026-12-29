"use server";

import { revalidatePath } from "next/cache";
import { after } from "next/server";
import { redirect } from "next/navigation";
import { z } from "zod";
import { secretCode } from "@/features/appointments/book";
import { onlineSessionClosed, onlineSessionsOn } from "@/features/appointments/queries";
import { SESSIONS } from "@/features/appointments/status";
import { getSettings } from "@/features/billing/queries";
import { parseMoney } from "@/features/billing/money";
import { tenDigits } from "@/features/crm/rules";
import { writeAudit } from "@/lib/audit";
import { addDays, dayToDb, dbToDay, hasPassed, isDay, today } from "@/lib/dates";
import { db } from "@/lib/db";
import { isEmail } from "@/lib/email";
import { getUser, requireModule, requireSignedIn } from "@/lib/session";
import { siteUrl } from "@/lib/site";
import { createOrder, gatewayMode, gatewayReady } from "./cashfree";
import { sendHospitalAlert } from "./booking-email";
import { confirmBooking } from "./confirm";
import { bookingOrderId, settleGatewayPayment } from "./gateway";
import { ensureRoom, joinUrl, videoReady } from "./daily";
import { claimLink, joinWindow, LINK_IN_USE } from "./join-window";
import {
  BOOK_DAYS_AHEAD, DESK_ROLES, feeBlocksJoin, isUpiId, upiIdOfLink, isUtr, MAX_UNPAID_PER_PHONE, SETTINGS_ROLES, UNPAID_HOURS,
  type RxItem,
} from "./rules";

export type ConsultState = {
  error?: string;
  success?: string;
  code?: string;
  values?: Record<string, string>;
  /** Opens Cashfree's checkout in the browser. */
  checkout?: { paymentSessionId: string; mode: "sandbox" | "production" };
} | undefined;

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
    url = await joinUrl(room, { name: user.name, doctor: true });
  } catch (error) {
    return { error: error instanceof Error ? error.message : "The video call could not be started." };
  }
  redirect(url);
}

const STAFF_ON_LINK = "You are signed in as staff, and this link is only for the patient. Doctors join from the Online consultation page. To test the link, open it in a private window or on another phone.";

/** Opens the Daily.co room for a patient using their secret join code. */
export async function joinAsPatient(_: ConsultState, form: FormData): Promise<ConsultState> {
  if (!videoReady()) return { error: "Video calls are not available right now. Please call the hospital." };
  const code = String(form.get("code") ?? "").trim();
  if (!code) return { error: "This link is not valid." };
  const visit = await db.appointment.findFirst({
    where: { joinCode: code, mode: "ONLINE" },
    select: {
      id: true, date: true, session: true, doctorId: true, status: true, videoRoom: true, joinDevice: true, feeStatus: true, patient: { select: { name: true } },
    },
  });
  if (!visit) return { error: "This consultation link could not be found." };
  if (visit.status === "CANCELLED") return { error: "This appointment has been cancelled." };
  if (feeBlocksJoin(visit.feeStatus)) return { error: "Please pay the consultation fee on this page first." };
  // Staff trying the link must not use it up for the patient.
  if (await getUser()) return { error: STAFF_ON_LINK };
  const window = await joinWindow(visit);
  if (window.state !== "OPEN") return { error: window.message };
  if (!(await claimLink(visit))) return { error: LINK_IN_USE };

  const day = dbToDay(visit.date);
  let url: string;
  try {
    const room = await ensureRoom(visit.id, day);
    if (visit.videoRoom !== room) {
      await db.appointment.update({ where: { id: visit.id }, data: { videoRoom: room } });
    }
    url = await joinUrl(room, { name: visit.patient.name, doctor: false });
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
  email: z.string().trim().toLowerCase().max(200, "Keep the email under 200 characters.")
    .refine((value) => !value || isEmail(value), "Enter a valid email address, or leave it empty."),
});

const SESSION_OVER = "This time is over or no longer open, so it cannot be booked. Please make a new booking.";

export async function createOnlineBooking(_: ConsultState, form: FormData): Promise<ConsultState> {
  const settings = await getSettings();
  if (!settings.onlineEnabled) return { error: "Online booking is currently closed." };

  const raw = Object.fromEntries(form) as Record<string, string>;
  const parsed = publicBookingSchema.safeParse({ reason: "", email: "", ...raw });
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

  const avail = await onlineSessionsOn(doctor.id, data.date);
  const slot = avail.sessions.find((s) => s.session === data.session);
  if (slot && hasPassed(data.date, slot.endMinute)) {
    return { error: "That session has already ended. Choose another session or date.", values: raw };
  }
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
      email: data.email || null,
      doctorId: data.doctorId,
      date: dayToDb(data.date),
      session: data.session,
      feePaise: settings.onlineFeePaise,
      status: "AWAITING_PAYMENT",
    },
  });
  redirect(`/customer-booking/${code}`);
}

export async function confirmFreeBooking(_: ConsultState, form: FormData): Promise<ConsultState> {
  const code = String(form.get("code") ?? "").trim();
  const booking = await db.onlineBooking.findUnique({ where: { code } });
  if (!booking) return { error: "This booking could not be found." };
  if (booking.feePaise !== 0) return { error: "This booking requires payment." };
  if (booking.status === "CONFIRMED") return { success: "Already confirmed." };
  if (booking.status === "CANCELLED") return { error: "This booking has been cancelled." };

  if (await onlineSessionClosed(booking.doctorId, dbToDay(booking.date), booking.session)) return { error: SESSION_OVER };

  const result = await confirmBooking({ bookingId: booking.id, payBy: "FREE", staffUserId: null });
  if ("error" in result) return { error: result.error };
  revalidatePath(`/customer-booking/${code}`);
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
  if (booking.feePaise <= 0) return { error: "No payment is needed for this booking." };
  // One UPI payment can pay for one booking only.
  const reused = await db.onlineBooking.findFirst({ where: { upiReference: ref, id: { not: booking.id } }, select: { id: true } })
    ?? await db.appointment.findFirst({ where: { feeUtr: ref }, select: { id: true } });
  if (reused) return { error: "This UTR number has already been used for another booking. Check the number in your payment app." };

  await db.onlineBooking.update({
    where: { id: booking.id },
    data: { status: "CHECKING_PAYMENT", payBy: "UPI", upiReference: ref, problem: null },
  });
  // Tell the hospital there is a payment to check, unless this same UTR was already sent.
  if (booking.upiReference !== ref) {
    const origin = await siteUrl();
    after(() => sendHospitalAlert(booking.id, origin, { kind: "check-utr" }));
  }
  revalidatePath(`/customer-booking/${code}`);
  revalidatePath("/consultation", "layout");
  return { success: "Submitted. The hospital desk will verify your payment and confirm your slot shortly." };
}

export async function startGatewayPayment(_: ConsultState, form: FormData): Promise<ConsultState> {
  if (!gatewayReady()) return { error: "Online payment is not available right now. Pay by UPI or call the hospital." };
  const code = String(form.get("code") ?? "").trim();
  const booking = await db.onlineBooking.findUnique({ where: { code } });
  if (!booking) return { error: "This booking could not be found." };
  if (booking.status === "CONFIRMED") redirect(`/customer-booking/${code}`);
  if (booking.status === "CANCELLED") return { error: "This booking has been cancelled." };
  if (booking.status === "CHECKING_PAYMENT") return { error: "Your payment is being checked by the hospital. Please wait for their confirmation." };
  if (booking.feePaise <= 0) return { error: "No payment is needed for this booking." };

  // An earlier attempt may already have gone through.
  if (booking.gatewayOrderId) {
    const earlier = await settleGatewayPayment(booking.id);
    if (earlier === "PAID" || earlier === "PAID_NEEDS_DESK") redirect(`/customer-booking/${code}`);
  }

  if (await onlineSessionClosed(booking.doctorId, dbToDay(booking.date), booking.session)) return { error: SESSION_OVER };

  // A fresh order for each attempt; Cashfree does not take the same order id twice.
  const orderId = bookingOrderId(booking.id);
  const origin = await siteUrl();
  let paymentSessionId: string | undefined;
  try {
    const order = await createOrder({
      orderId,
      paise: booking.feePaise,
      customer: { id: `p${booking.phone}`, name: booking.name, phone: booking.phone },
      returnUrl: `${origin}/customer-booking/${code}?paid=1`,
      // A payment page left open must not take money long after the session.
      minutesOpen: 30,
      note: `Online consultation ${booking.code.slice(0, 6).toUpperCase()}`,
    });
    paymentSessionId = order.payment_session_id;
  } catch {
    return { error: "The payment page could not be opened. Try again in a minute, or pay by UPI." };
  }
  if (!paymentSessionId) return { error: "The payment page could not be opened. Try again in a minute, or pay by UPI." };
  await db.onlineBooking.update({ where: { id: booking.id }, data: { gatewayOrderId: orderId, payBy: "GATEWAY", problem: null } });
  return { checkout: { paymentSessionId, mode: gatewayMode() } };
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
  const booking = await db.onlineBooking.findUnique({ where: { id: bookingId }, select: { id: true, payBy: true, gatewayOrderId: true } });
  if (!booking) return { error: "This booking could not be found." };

  if (booking.payBy === "GATEWAY" && booking.gatewayOrderId) {
    // Only Cashfree can say an online payment was made.
    const settled = await settleGatewayPayment(booking.id);
    revalidatePath("/consultation", "layout");
    if (settled === "PAID") redirect(`/consultation/bookings?confirmed=${booking.id}`);
    if (settled === "PAID_NEEDS_DESK") {
      const fresh = await db.onlineBooking.findUnique({ where: { id: booking.id }, select: { problem: true } });
      return { error: fresh?.problem ?? "Paid, but the visit could not be booked." };
    }
    if (settled === "NOT_PAID") return { error: "Cashfree says this booking is not paid yet." };
    return { error: "Cashfree could not be reached. Try again in a minute." };
  }

  const result = await confirmBooking({ bookingId, payBy: "UPI", staffUserId: user.id, reference: reference || undefined });
  if ("error" in result) return { error: result.error };
  revalidatePath("/consultation", "layout");
  revalidatePath("/appointments", "layout");
  revalidatePath("/billing", "layout");
  // The row leaves the "to check" list, so show the result and the join link at the top.
  redirect(`/consultation/bookings?confirmed=${bookingId}`);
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
  revalidatePath(`/customer-booking/${booking.code}`);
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
  revalidatePath(`/customer-booking/${booking.code}`);
  redirect(`/consultation/bookings?cancelled=${bookingId}`);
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
  const upiQrLink = String(form.get("upiQrLink") ?? "").trim();
  if (upiQrLink && (upiQrLink.length > 500 || !upiIdOfLink(upiQrLink))) {
    return { error: "The QR link must start with upi://pay?pa= followed by a valid UPI ID. Copy it exactly from your QR." };
  }

  await db.$transaction(async (tx) => {
    await tx.hospitalSettings.upsert({
      where: { id: 1 },
      create: { id: 1, onlineEnabled, onlineFeePaise: feePaise, upiId: upiId || null, upiName: upiName || null, upiQrLink: upiQrLink || null },
      update: { onlineEnabled, onlineFeePaise: feePaise, upiId: upiId || null, upiName: upiName || null, upiQrLink: upiQrLink || null },
    });
    await writeAudit(tx, {
      userId: user.id, action: "settings.online", entity: "HospitalSettings", entityId: "1",
      details: { onlineEnabled, onlineFeePaise: feePaise, upiId: upiId || null, upiName: upiName || null, upiQrLink: upiQrLink || null },
    });
  });
  revalidatePath("/consultation", "layout");
  revalidatePath("/customer-booking", "layout");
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
  revalidatePath("/customer-booking", "layout");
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
