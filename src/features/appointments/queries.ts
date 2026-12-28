import "server-only";
import type { DaySession } from "@/generated/prisma/enums";
import { dayToDb, hasPassed, weekdayOf } from "@/lib/dates";
import { db } from "@/lib/db";

export function listDoctors() {
  return db.user.findMany({
    where: { role: "DOCTOR", active: true },
    select: { id: true, name: true, speciality: true, hours: { orderBy: { session: "asc" } } },
    orderBy: { name: "asc" },
  });
}

export type SessionOption = {
  session: DaySession;
  startMinute: number;
  endMinute: number;
  booked: number;
  maxPatients: number;
};

/** Which sessions a doctor works on a day, and how full each one is. */
export async function sessionsOn(doctorId: string, day: string) {
  const date = dayToDb(day);
  const [leave, hours, counts] = await Promise.all([
    db.doctorLeave.findUnique({ where: { doctorId_date: { doctorId, date } } }),
    db.doctorHours.findMany({ where: { doctorId, weekdays: { has: weekdayOf(day) } }, orderBy: { session: "asc" } }),
    db.appointment.groupBy({
      by: ["session"],
      where: { doctorId, date, status: { not: "CANCELLED" } },
      _count: true,
    }),
  ]);
  const sessions: SessionOption[] = leave
    ? []
    : hours.map(({ session, startMinute, endMinute, maxPatients }) => ({
        session, startMinute, endMinute, maxPatients,
        booked: counts.find((c) => c.session === session)?._count ?? 0,
      }));
  return { onLeave: Boolean(leave), sessions };
}

/** Whether a doctor's session on a day has already finished. */
export async function sessionOver(doctorId: string, day: string, session: DaySession) {
  const hours = await db.doctorHours.findUnique({ where: { doctorId_session: { doctorId, session } }, select: { endMinute: true } });
  return hasPassed(day, hours?.endMinute ?? 24 * 60);
}

export function listAppointments(day: string, doctorId?: string) {
  return db.appointment.findMany({
    where: { date: dayToDb(day), doctorId },
    select: {
      id: true, token: true, status: true, session: true, mode: true, reason: true, arrivedAt: true, feeStatus: true,
      doctor: { select: { id: true, name: true, speciality: true } },
      patient: { select: { id: true, number: true, name: true, gender: true, dateOfBirth: true, phone: true } },
    },
    orderBy: [{ doctor: { name: "asc" } }, { session: "asc" }, { token: "asc" }],
  });
}
export type AppointmentRow = Awaited<ReturnType<typeof listAppointments>>[number];
