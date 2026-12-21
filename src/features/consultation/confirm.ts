import "server-only";
import { randomUUID } from "node:crypto";
import type { Prisma } from "@/generated/prisma/client";
import type { BookingPayBy } from "@/generated/prisma/enums";
import { bookSlot } from "@/features/appointments/book";
import { calculateBill } from "@/features/billing/money";
import { financialYearOf } from "@/features/billing/rules";
import { writeAudit } from "@/lib/audit";
import { dbToDay, today } from "@/lib/dates";

/**
 * Turns a paid (or free) online booking into a patient record (if new), an
 * online appointment with a join code, and a consultation bill with payment.
 */
export async function confirmBookingInTx(
  tx: Prisma.TransactionClient,
  input: {
    bookingId: string;
    payBy: BookingPayBy;
    staffUserId: string | null;
    reference?: string | null;
  },
) {
  const booking = await tx.onlineBooking.findUnique({ where: { id: input.bookingId } });
  if (!booking) return { error: "The booking could not be found." } as const;
  if (booking.status === "CONFIRMED" && booking.appointmentId) {
    return { alreadyConfirmed: true, appointmentId: booking.appointmentId, billId: booking.billId } as const;
  }
  if (booking.status === "CANCELLED") {
    return { error: "This booking has been cancelled." } as const;
  }

  // Record who owns automated confirmations (gateway / free) on bill/payment FKs.
  const recordUserId = input.staffUserId ?? booking.doctorId;

  // Match an existing patient with the same phone and name, otherwise register one.
  let patientId = booking.patientId;
  if (!patientId) {
    const existing = await tx.patient.findFirst({
      where: { phone: booking.phone, name: { equals: booking.name, mode: "insensitive" } },
      select: { id: true },
    });
    if (existing) {
      patientId = existing.id;
    } else {
      const birthYear = new Date().getUTCFullYear() - booking.age;
      const patient = await tx.patient.create({
        data: {
          name: booking.name,
          phone: booking.phone,
          gender: booking.gender,
          dateOfBirth: new Date(Date.UTC(birthYear, 0, 1)),
          dobEstimated: true,
        },
        select: { id: true },
      });
      patientId = patient.id;
      await writeAudit(tx, {
        userId: recordUserId,
        action: "patient.create-online",
        entity: "Patient",
        entityId: patient.id,
        details: { bookingId: booking.id, automatic: !input.staffUserId },
      });
    }
  }

  const slot = await bookSlot(tx, {
    patientId,
    doctorId: booking.doctorId,
    date: dbToDay(booking.date),
    session: booking.session,
    reason: booking.reason,
    mode: "ONLINE",
    arrived: false,
    userId: recordUserId,
  });
  if ("error" in slot) return { error: slot.error } as const;

  let billId: string | null = null;
  if (booking.feePaise > 0) {
    const settings = await tx.hospitalSettings.findUnique({ where: { id: 1 } });
    const gstEnabled = Boolean(settings?.gstEnabled);
    const calc = calculateBill(
      [{ quantity: 1, unitPricePaise: booking.feePaise, gstRateBp: 0 }],
      0,
      gstEnabled,
    );
    const financialYear = financialYearOf(today());
    const { last: serial } = await tx.billCounter.upsert({
      where: { financialYear },
      create: { financialYear, last: 1 },
      update: { last: { increment: 1 } },
    });
    const bill = await tx.bill.create({
      data: {
        financialYear,
        serial,
        requestKey: randomUUID(),
        department: "CONSULTATION",
        patientId,
        appointmentId: slot.appointment.id,
        customerName: booking.name,
        customerPhone: booking.phone,
        taxed: gstEnabled,
        gstin: gstEnabled ? settings?.gstin ?? null : null,
        subtotalPaise: calc.subtotalPaise,
        discountPaise: 0,
        taxPaise: calc.taxPaise,
        totalPaise: calc.totalPaise,
        paidPaise: calc.totalPaise,
        madeById: recordUserId,
        items: {
          create: calc.items.map((item, position) => ({
            position,
            name: "Online consultation",
            quantity: item.quantity,
            unitPricePaise: item.unitPricePaise,
            gstRateBp: item.gstRateBp,
            discountPaise: item.discountPaise,
            taxPaise: item.taxPaise,
            totalPaise: item.totalPaise,
          })),
        },
        payments: {
          create: {
            kind: "PAYMENT",
            method: input.payBy === "GATEWAY" ? "ONLINE" : "UPI",
            amountPaise: calc.totalPaise,
            reference: input.reference ?? booking.upiReference ?? booking.gatewayOrderId ?? null,
            takenById: recordUserId,
          },
        },
      },
      select: { id: true },
    });
    billId = bill.id;
  }

  await tx.onlineBooking.update({
    where: { id: booking.id },
    data: {
      status: "CONFIRMED",
      payBy: input.payBy,
      patientId,
      appointmentId: slot.appointment.id,
      billId,
      problem: null,
      confirmedAt: new Date(),
      confirmedById: input.staffUserId,
    },
  });

  await writeAudit(tx, {
    userId: recordUserId,
    action: "online-booking.confirm",
    entity: "OnlineBooking",
    entityId: booking.id,
    details: { payBy: input.payBy, appointmentId: slot.appointment.id, billId, automatic: !input.staffUserId },
  });

  return { alreadyConfirmed: false, appointmentId: slot.appointment.id, billId } as const;
}
