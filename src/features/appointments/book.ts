import "server-only";
import { randomBytes } from "node:crypto";
import type { Prisma } from "@/generated/prisma/client";
import type { DaySession, VisitMode } from "@/generated/prisma/enums";
import { writeAudit } from "@/lib/audit";
import { dayToDb, weekdayOf } from "@/lib/dates";
import { SESSION_LABELS } from "./status";

/** Long and random, so a patient's link cannot be guessed. */
export const secretCode = () => randomBytes(18).toString("base64url");

type Slot = {
  patientId: string;
  doctorId: string;
  date: string;
  session: DaySession;
  reason: string | null;
  mode: VisitMode;
  arrived: boolean;
  userId: string;
};

/**
 * Books a token, checking the doctor's hours, leave and session limit. Used by
 * the front desk and by online bookings, so both follow the same rules.
 */
export async function bookSlot(tx: Prisma.TransactionClient, slot: Slot) {
  const { patientId, doctorId, date, session, mode } = slot;
  const dbDate = dayToDb(date);
  // One booking at a time per doctor and day, so tokens and limits stay correct.
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`${doctorId}:${date}`}, 0))`;

  const doctor = await tx.user.findFirst({ where: { id: doctorId, role: "DOCTOR", active: true }, select: { id: true } });
  const patient = await tx.patient.findUnique({ where: { id: patientId }, select: { id: true } });
  if (!doctor || !patient) return { error: "The doctor or patient could not be found." } as const;

  // Online visits only in the dates and times opened for them; clinic visits in the weekly hours.
  const weekly = mode === "CLINIC" ? await tx.doctorHours.findUnique({ where: { doctorId_session: { doctorId, session } } }) : null;
  const hours = mode === "ONLINE"
    ? await tx.onlineHours.findUnique({ where: { doctorId_date_session: { doctorId, date: dbDate, session } } })
    : weekly?.weekdays.includes(weekdayOf(date)) ? weekly : null;
  const leave = await tx.doctorLeave.findUnique({ where: { doctorId_date: { doctorId, date: dbDate } } });
  if (!hours || leave) return { error: "The doctor is not available in this session." } as const;

  const existing = await tx.appointment.findMany({
    where: { doctorId, date: dbDate },
    select: { patientId: true, session: true, token: true, status: true, mode: true },
  });
  const open = existing.filter((a) => a.status !== "CANCELLED");
  const same = open.find((a) => a.patientId === patientId && a.status !== "DONE" && a.status !== "NO_SHOW");
  if (same) return { error: `This patient already has token ${same.token} with this doctor on this day.` } as const;
  if (open.filter((a) => a.session === session && a.mode === mode).length >= hours.maxPatients) {
    return { error: `The ${SESSION_LABELS[session].toLowerCase()} session is full.` } as const;
  }

  const token = Math.max(0, ...existing.map((a) => a.token)) + 1;
  const appointment = await tx.appointment.create({
    data: {
      patientId, doctorId, date: dbDate, session, token, mode, reason: slot.reason,
      joinCode: mode === "ONLINE" ? secretCode() : null,
      status: slot.arrived ? "WAITING" : "BOOKED",
      arrivedAt: slot.arrived ? new Date() : null,
    },
  });
  await writeAudit(tx, {
    userId: slot.userId, action: "appointment.book", entity: "Appointment", entityId: appointment.id,
    details: { patientId, doctorId, date, session, token, mode },
  });
  return { appointment } as const;
}
