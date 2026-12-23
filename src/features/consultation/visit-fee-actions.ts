"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { after } from "next/server";
import { z } from "zod";
import { METHODS } from "@/features/billing/rules";
import { db } from "@/lib/db";
import { requireModule } from "@/lib/session";
import { siteUrl } from "@/lib/site";
import type { ConsultState } from "./actions";
import { sendVisitFeeAlert } from "./booking-email";
import { createOrder, gatewayMode, gatewayReady } from "./cashfree";
import { DESK_ROLES, feeBlocksJoin, isUtr } from "./rules";
import { markVisitPaid, rejectVisitUtr, settleVisitFee, waiveVisitFee } from "./visit-fee";

/* ───────────────────────── On the patient's join page ───────────────────────── */

const visitByCode = (code: string) =>
  db.appointment.findFirst({
    where: { joinCode: code, mode: "ONLINE" },
    select: { id: true, status: true, feeStatus: true, feePaise: true, feeUtr: true, feeOrderId: true, patient: { select: { name: true, phone: true } } },
  });

/** The patient paid by UPI and sends the reference (UTR) for the desk to check. */
export async function sendVisitUtr(_: ConsultState, form: FormData): Promise<ConsultState> {
  const code = String(form.get("code") ?? "").trim();
  const utr = String(form.get("upiReference") ?? "").replace(/\s+/g, "");
  if (!isUtr(utr)) return { error: "Enter the 12-digit UPI reference (UTR) number from your payment app." };

  const visit = await visitByCode(code);
  if (!visit) return { error: "This consultation link could not be found." };
  if (visit.status === "CANCELLED") return { error: "This appointment has been cancelled." };
  if (!feeBlocksJoin(visit.feeStatus)) return { success: "No payment is needed now. Refresh this page to join." };
  if (visit.feeStatus === "CHECKING") return { success: "Your UPI reference is already with the hospital desk." };
  // One UPI payment pays for one visit only, here or on the booking page.
  const [visitUse, bookingUse] = await Promise.all([
    db.appointment.findFirst({ where: { feeUtr: utr, id: { not: visit.id } }, select: { id: true } }),
    db.onlineBooking.findFirst({ where: { upiReference: utr }, select: { id: true } }),
  ]);
  if (visitUse || bookingUse) return { error: "This UTR number has already been used for another payment. Check the number in your payment app." };

  const { count } = await db.appointment.updateMany({
    where: { id: visit.id, feeStatus: "UNPAID" },
    data: { feeStatus: "CHECKING", feeUtr: utr, feeProblem: null },
  });
  if (count > 0) {
    const origin = await siteUrl();
    after(() => sendVisitFeeAlert(visit.id, origin, "check-utr"));
  }
  revalidatePath(`/join/${code}`);
  revalidatePath("/appointments", "layout");
  return { success: "Sent. The hospital desk will check your payment; this page lets you join once it is confirmed." };
}

/** Opens Cashfree's checkout for the visit fee. */
export async function startVisitPayment(_: ConsultState, form: FormData): Promise<ConsultState> {
  if (!gatewayReady()) return { error: "Online payment is not available right now. Pay by UPI or call the hospital." };
  const code = String(form.get("code") ?? "").trim();
  const visit = await visitByCode(code);
  if (!visit) return { error: "This consultation link could not be found." };
  if (visit.status === "CANCELLED") return { error: "This appointment has been cancelled." };
  if (!feeBlocksJoin(visit.feeStatus)) redirect(`/join/${code}`);
  if (visit.feeStatus === "CHECKING") return { error: "Your UPI payment is being checked by the hospital. Please wait for them." };

  const origin = await siteUrl();
  // An earlier attempt may already have gone through.
  if (visit.feeOrderId) {
    const earlier = await settleVisitFee(visit.id, origin);
    if (earlier === "PAID" || earlier === "NEEDS_DESK") redirect(`/join/${code}`);
  }

  // A fresh order for each attempt; Cashfree does not take the same order id twice.
  const orderId = `vh_a_${visit.id}_${Date.now().toString(36)}`;
  let paymentSessionId: string | undefined;
  try {
    const order = await createOrder({
      orderId,
      paise: visit.feePaise ?? 0,
      customer: { id: `p${visit.patient.phone}`, name: visit.patient.name, phone: visit.patient.phone },
      returnUrl: `${origin}/join/${code}?paid=1`,
      note: `Video consultation VC-${code.slice(0, 6).toUpperCase()}`,
    });
    paymentSessionId = order.payment_session_id;
  } catch {
    return { error: "The payment page could not be opened. Try again in a minute, or pay by UPI." };
  }
  if (!paymentSessionId) return { error: "The payment page could not be opened. Try again in a minute, or pay by UPI." };
  await db.appointment.update({ where: { id: visit.id }, data: { feeOrderId: orderId, feeProblem: null } });
  return { checkout: { paymentSessionId, mode: gatewayMode() } };
}

/* ─────────────────────────── At the hospital desk ─────────────────────────── */

const deskUser = () => requireModule("appointments", DESK_ROLES);
const appointmentId = (form: FormData) => z.string().min(1).max(60).parse(String(form.get("appointmentId") ?? ""));
/** Back to the appointment, with a note at the top saying what was done. */
const done = (id: string, fee: "paid" | "counter" | "waived" | "rejected" | "online"): never => {
  revalidatePath("/appointments", "layout");
  revalidatePath("/consultation", "layout");
  revalidatePath("/billing", "layout");
  redirect(`/appointments/${id}?fee=${fee}`);
};

/** The UPI reference was found in the account. */
export async function confirmVisitUtr(_: ConsultState, form: FormData): Promise<ConsultState> {
  const user = await deskUser();
  const id = appointmentId(form);
  const visit = await db.appointment.findUnique({ where: { id }, select: { feeStatus: true, feeUtr: true } });
  if (visit?.feeStatus !== "CHECKING") return { error: "There is no UPI payment to check on this appointment." };
  const result = await markVisitPaid({ appointmentId: id, method: "UPI", reference: visit.feeUtr, staffUserId: user.id, how: "upi-checked" });
  if ("error" in result) return { error: result.error };
  return done(id, "paid");
}

/** The UPI reference was not found: the patient sees this note and can pay again. */
export async function rejectVisitPayment(_: ConsultState, form: FormData): Promise<ConsultState> {
  const user = await deskUser();
  const id = appointmentId(form);
  const problem = z.string().trim().min(3, "Write what the patient should do.").max(300).safeParse(String(form.get("problem") ?? ""));
  if (!problem.success) return { error: problem.error.issues[0].message };
  const result = await rejectVisitUtr(id, user.id, problem.data);
  if ("error" in result) return { error: result.error };
  return done(id, "rejected");
}

const counterSchema = z.object({
  method: z.enum(METHODS, "Choose how they paid."),
  reference: z.string().trim().max(60, "Keep the reference under 60 characters."),
});

/** Paid at the counter: cash, card or UPI to the hospital directly. */
export async function visitPaidAtCounter(_: ConsultState, form: FormData): Promise<ConsultState> {
  const user = await deskUser();
  const id = appointmentId(form);
  const parsed = counterSchema.safeParse({ reference: "", ...Object.fromEntries(form) });
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const result = await markVisitPaid({ appointmentId: id, method: parsed.data.method, reference: parsed.data.reference || null, staffUserId: user.id, how: "counter" });
  if ("error" in result) return { error: result.error };
  if ("already" in result) return { error: "The fee on this appointment is already settled." };
  return done(id, "counter");
}

/** No fee for this visit, such as a free review. */
export async function waiveVisitPayment(_: ConsultState, form: FormData): Promise<ConsultState> {
  const user = await deskUser();
  const id = appointmentId(form);
  const reason = z.string().trim().max(200, "Keep the reason under 200 characters.").safeParse(String(form.get("reason") ?? ""));
  if (!reason.success) return { error: reason.error.issues[0].message };
  const result = await waiveVisitFee(id, user.id, reason.data);
  if ("error" in result) return { error: result.error };
  return done(id, "waived");
}

/** Asks Cashfree about the patient's online payment. */
export async function checkVisitCashfree(_: ConsultState, form: FormData): Promise<ConsultState> {
  await deskUser();
  const id = appointmentId(form);
  const settled = await settleVisitFee(id, await siteUrl());
  revalidatePath(`/appointments/${id}`);
  if (settled === "PAID") return done(id, "online");
  if (settled === "NOT_PAID") return { error: "Cashfree says the latest online payment is not complete." };
  if (settled === "NEEDS_DESK") return { error: "Cashfree took a payment that needs checking; see the note on this appointment." };
  return { error: "Cashfree could not be reached, or there is no online payment. Try again in a minute." };
}
