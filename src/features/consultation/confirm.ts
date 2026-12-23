import "server-only";
import { randomUUID } from "node:crypto";
import { after } from "next/server";
import type { Prisma } from "@/generated/prisma/client";
import type { BookingPayBy } from "@/generated/prisma/enums";
import { bookSlot } from "@/features/appointments/book";
import { calculateBill } from "@/features/billing/money";
import { financialYearOf } from "@/features/billing/rules";
import { writeAudit } from "@/lib/audit";
import { dayToDb, dbToDay, today } from "@/lib/dates";
import { db } from "@/lib/db";
import { siteUrl } from "@/lib/site";
import { emailConfirmedBooking } from "./booking-email";
import { SYSTEM_USERNAME } from "./rules";

/** Stops a confirmation and undoes everything it did so far. */
class BookingProblem extends Error {}


/**
 * The staff account that automatic confirmations are recorded under, so bills
 * and the audit log say "Online booking" rather than naming a real person.
 * It is never active, so nobody can sign in with it.
 */
async function systemUserId(tx: Prisma.TransactionClient) {
  const user = await tx.user.upsert({
    where: { username: SYSTEM_USERNAME },
    create: {
      username: SYSTEM_USERNAME, name: "Online booking", role: "RECEPTION",
      passwordHash: "!", mustChangePassword: false, active: false,
    },
    update: {},
    select: { id: true },
  });
  return user.id;
}

type ConfirmInput = { bookingId: string; payBy: BookingPayBy; staffUserId: string | null; reference?: string | null };

/**
 * Confirms a booking in its own transaction; a problem leaves nothing half-done.
 * Then emails the patient the video call link (if they gave an email) and tells the hospital.
 */
export async function confirmBooking(input: ConfirmInput) {
  try {
    const result = await db.$transaction((tx) => confirmBookingInTx(tx, input));
    if (!("error" in result) && !result.alreadyConfirmed) {
      // Read the address now: request data is not available inside after() on a page.
      const origin = await siteUrl();
      after(() => emailConfirmedBooking(input.bookingId, origin));
    }
    return result;
  } catch (error) {
    if (error instanceof BookingProblem) return { error: error.message } as const;
    throw error;
  }
}

/**
 * Turns a paid (or free) online booking into a patient record (if new), an
 * online appointment with a join code, and a consultation bill with payment.
 */
async function confirmBookingInTx(tx: Prisma.TransactionClient, input: ConfirmInput) {
  // Lock the booking, so a desk click and a payment return cannot both confirm it.
  await tx.$queryRaw`SELECT "id" FROM "OnlineBooking" WHERE "id" = ${input.bookingId} FOR UPDATE`;
  const booking = await tx.onlineBooking.findUnique({ where: { id: input.bookingId } });
  if (!booking) return { error: "The booking could not be found." } as const;
  if (booking.status === "CONFIRMED" && booking.appointmentId) {
    return { alreadyConfirmed: true, appointmentId: booking.appointmentId, billId: booking.billId } as const;
  }
  if (booking.status === "CANCELLED") {
    return { error: "This booking has been cancelled." } as const;
  }

  const recordUserId = input.staffUserId ?? (await systemUserId(tx));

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
      // Same estimate as the front desk: this date, so many years ago.
      const now = today();
      const dob = dayToDb(`${Number(now.slice(0, 4)) - booking.age}${now.slice(4).replace("-02-29", "-02-28")}`);
      const patient = await tx.patient.create({
        data: {
          name: booking.name,
          phone: booking.phone,
          gender: booking.gender,
          dateOfBirth: dob,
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
  if ("error" in slot) throw new BookingProblem(slot.error);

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
