import "server-only";
import type { PaymentMethod } from "@/generated/prisma/enums";
import { writeAudit } from "@/lib/audit";
import { db } from "@/lib/db";
import { sendVisitFeeAlert } from "./booking-email";
import { gatewayReady, getOrder } from "./cashfree";
import { createFeeBill, systemUserId } from "./fee-bill";
import { feeBlocksJoin } from "./rules";

/*
 * The fee lock on online visits that staff book. The patient opens the join
 * link, pays (Cashfree, or UPI with a reference the desk checks), and only
 * then can join. Staff can also take the fee at the counter or waive it.
 */

type Paid = { appointmentId: string; method: PaymentMethod; reference: string | null; staffUserId: string | null; how: string };

/** Records the fee as paid with a bill, once. Safe to call again: a second call changes nothing. */
export async function markVisitPaid(input: Paid) {
  return db.$transaction(async (tx) => {
    // Lock the visit, so a desk click and a payment return cannot both bill it.
    await tx.$queryRaw`SELECT "id" FROM "Appointment" WHERE "id" = ${input.appointmentId} FOR UPDATE`;
    const visit = await tx.appointment.findUnique({
      where: { id: input.appointmentId },
      select: { id: true, status: true, feeStatus: true, feePaise: true, patient: { select: { id: true, name: true, phone: true } } },
    });
    if (!visit) return { error: "This appointment could not be found." } as const;
    if (!feeBlocksJoin(visit.feeStatus)) return { already: true } as const;
    if (visit.status === "CANCELLED") return { error: "This appointment is cancelled." } as const;

    const userId = input.staffUserId ?? (await systemUserId(tx));
    const bill = await createFeeBill(tx, {
      patientId: visit.patient.id,
      appointmentId: visit.id,
      customerName: visit.patient.name,
      customerPhone: visit.patient.phone,
      feePaise: visit.feePaise ?? 0,
      method: input.method,
      reference: input.reference,
      userId,
    });
    await tx.appointment.update({ where: { id: visit.id }, data: { feeStatus: "PAID", feeProblem: null } });
    await writeAudit(tx, {
      userId,
      action: "visit-fee.paid",
      entity: "Appointment",
      entityId: visit.id,
      details: { how: input.how, method: input.method, reference: input.reference, billId: bill.id, automatic: !input.staffUserId },
    });
    return { billId: bill.id } as const;
  });
}

/** Lets the patient join without paying. */
export async function waiveVisitFee(appointmentId: string, staffUserId: string, reason: string) {
  return db.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT "id" FROM "Appointment" WHERE "id" = ${appointmentId} FOR UPDATE`;
    const visit = await tx.appointment.findUnique({ where: { id: appointmentId }, select: { feeStatus: true } });
    if (!visit || !feeBlocksJoin(visit.feeStatus)) return { error: "The fee on this appointment can no longer be changed." } as const;
    await tx.appointment.update({ where: { id: appointmentId }, data: { feeStatus: "WAIVED", feeProblem: null } });
    await writeAudit(tx, { userId: staffUserId, action: "visit-fee.waive", entity: "Appointment", entityId: appointmentId, details: { reason } });
    return { ok: true } as const;
  });
}

/** The UPI reference could not be found in the account: the patient is asked to pay again or call. */
export async function rejectVisitUtr(appointmentId: string, staffUserId: string, problem: string) {
  return db.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT "id" FROM "Appointment" WHERE "id" = ${appointmentId} FOR UPDATE`;
    const visit = await tx.appointment.findUnique({ where: { id: appointmentId }, select: { feeStatus: true, feeUtr: true } });
    if (visit?.feeStatus !== "CHECKING") return { error: "There is no UPI payment to check on this appointment." } as const;
    await tx.appointment.update({ where: { id: appointmentId }, data: { feeStatus: "UNPAID", feeUtr: null, feeProblem: problem } });
    await writeAudit(tx, { userId: staffUserId, action: "visit-fee.reject-utr", entity: "Appointment", entityId: appointmentId, details: { utr: visit.feeUtr, problem } });
    return { ok: true } as const;
  });
}

export type FeeSettled = "PAID" | "NOT_PAID" | "NEEDS_DESK" | "UNKNOWN";

/**
 * Asks Cashfree whether the visit's latest order was paid and records it.
 * Only Cashfree's own answer counts, never the browser coming back.
 */
export async function settleVisitFee(appointmentId: string, origin: string): Promise<FeeSettled> {
  const visit = await db.appointment.findUnique({
    where: { id: appointmentId },
    select: { id: true, feeStatus: true, feePaise: true, feeOrderId: true, feeProblem: true },
  });
  if (!visit?.feeOrderId || !gatewayReady()) return "UNKNOWN";
  if (!feeBlocksJoin(visit.feeStatus)) return visit.feeStatus === "PAID" ? "PAID" : "NOT_PAID";

  let order;
  try {
    order = await getOrder(visit.feeOrderId);
  } catch {
    return "UNKNOWN";
  }
  if (order.order_status !== "PAID") return "NOT_PAID";

  const paidPaise = Math.round(Number(order.order_amount) * 100);
  if (paidPaise !== visit.feePaise) {
    const problem = `Paid ${(paidPaise / 100).toFixed(2)} online, but the fee is ${((visit.feePaise ?? 0) / 100).toFixed(2)}. The hospital will call you.`;
    if (visit.feeProblem !== problem) await db.appointment.update({ where: { id: visit.id }, data: { feeProblem: problem } });
    return "NEEDS_DESK";
  }
  const result = await markVisitPaid({ appointmentId: visit.id, method: "ONLINE", reference: order.order_id, staffUserId: null, how: "cashfree" });
  if ("error" in result && result.error) {
    // Money came in for a visit that was cancelled meanwhile: the desk refunds it.
    await db.appointment.update({ where: { id: visit.id }, data: { feeProblem: `Paid online, but ${result.error.toLowerCase()} The hospital will call you about a refund.` } });
    return "NEEDS_DESK";
  }
  if ("billId" in result) await sendVisitFeeAlert(visit.id, origin, "paid-online");
  return "PAID";
}
