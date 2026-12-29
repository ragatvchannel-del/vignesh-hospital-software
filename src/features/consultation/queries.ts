import "server-only";
import type { Prisma } from "@/generated/prisma/client";
import type { OnlineBookingStatus, Role } from "@/generated/prisma/enums";
import { addDays, dayToDb, today } from "@/lib/dates";
import { db } from "@/lib/db";
import { BOOK_DAYS_AHEAD, type RxItem } from "./rules";

const soon = () => ({ gte: dayToDb(today()), lte: dayToDb(addDays(today(), BOOK_DAYS_AHEAD)) });

/** Doctors patients can book for an online video consultation. */
export function onlineDoctors() {
  return db.user.findMany({
    where: { role: "DOCTOR", active: true, onlineConsult: true },
    select: {
      id: true,
      name: true,
      speciality: true,
      onlineHours: { where: { date: soon() }, orderBy: [{ date: "asc" }, { startMinute: "asc" }] },
      leaves: { where: { date: soon() }, select: { date: true } },
    },
    orderBy: { name: "asc" },
  });
}

/** Public lookup of a booking by its secret code. */
export function bookingByCode(code: string) {
  return db.onlineBooking.findUnique({
    where: { code },
    include: {
      doctor: { select: { id: true, name: true, speciality: true } },
      appointment: {
        select: {
          id: true, token: true, status: true, joinCode: true, date: true, session: true,
          prescription: { select: { code: true } },
        },
      },
    },
  });
}

/** Public lookup of an online appointment by its secret join code. */
export function visitByJoinCode(joinCode: string) {
  return db.appointment.findFirst({
    where: { joinCode, mode: "ONLINE" },
    select: {
      id: true, doctorId: true, date: true, session: true, token: true, status: true, reason: true, videoRoom: true, joinDevice: true,
      feeStatus: true, feePaise: true, feeUtr: true, feeOrderId: true, feeProblem: true,
      doctor: { select: { name: true, speciality: true } },
      patient: { select: { name: true } },
      prescription: { select: { code: true } },
    },
  });
}

/** Public lookup of a prescription by its secret code. */
export async function prescriptionByCode(code: string) {
  const rx = await db.prescription.findUnique({
    where: { code },
    include: {
      appointment: {
        select: {
          date: true, token: true, diagnosis: true,
          doctor: { select: { name: true, speciality: true } },
          patient: { select: { name: true, number: true, gender: true, dateOfBirth: true, phone: true } },
        },
      },
    },
  });
  if (!rx) return null;
  return { ...rx, items: (Array.isArray(rx.items) ? rx.items : []) as unknown as RxItem[] };
}

/** Prescription attached to an appointment (for doctors). */
export async function prescriptionFor(appointmentId: string) {
  const rx = await db.prescription.findUnique({ where: { appointmentId } });
  if (!rx) return null;
  return { ...rx, items: (Array.isArray(rx.items) ? rx.items : []) as unknown as RxItem[] };
}

const bookingRow = {
  id: true, code: true, name: true, phone: true, gender: true, age: true, reason: true,
  date: true, session: true, feePaise: true, status: true, payBy: true, upiReference: true, gatewayOrderId: true,
  problem: true, createdAt: true, appointmentId: true, billId: true, email: true, emailSentAt: true,
  doctor: { select: { id: true, name: true } },
  appointment: { select: { id: true, token: true, status: true } },
} satisfies Prisma.OnlineBookingSelect;
export type BookingRow = Prisma.OnlineBookingGetPayload<{ select: typeof bookingRow }>;

export function listOnlineBookings(status?: OnlineBookingStatus) {
  return db.onlineBooking.findMany({
    where: status ? { status } : undefined,
    select: bookingRow,
    orderBy: [{ status: "asc" }, { createdAt: "desc" }],
    take: 200,
  });
}

export const checkingPaymentCount = () => db.onlineBooking.count({ where: { status: "CHECKING_PAYMENT" } });

/** Online video consultations for today and upcoming days. */
export function onlineConsultations(viewer: { id: string; role: Role }, includePast = false) {
  return db.appointment.findMany({
    where: {
      mode: "ONLINE",
      ...(viewer.role === "DOCTOR" && { doctorId: viewer.id }),
      ...(!includePast && { date: { gte: dayToDb(today()) }, status: { not: "CANCELLED" } }),
    },
    select: {
      id: true, date: true, session: true, token: true, status: true, reason: true, joinCode: true, videoRoom: true,
      feeStatus: true, feePaise: true,
      doctor: { select: { id: true, name: true, speciality: true } },
      patient: { select: { id: true, number: true, name: true, gender: true, dateOfBirth: true, phone: true } },
      prescription: { select: { code: true } },
    },
    orderBy: [{ date: includePast ? "desc" : "asc" }, { session: "asc" }, { token: "asc" }],
    take: 100,
  });
}
