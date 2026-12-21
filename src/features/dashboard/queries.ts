import "server-only";
import { addDays, dayToDb, dbToDay, today, weekdayOf } from "@/lib/dates";
import { db } from "@/lib/db";

export type DayCount = { day: string; booked: number; seen: number };

/** Appointments per day for the last and the next 7 days. Pass a doctor's id to count only theirs. */
export async function bookingsByDay(doctorId?: string) {
  const now = today();
  const [from, to] = [addDays(now, -6), addDays(now, 7)];
  const rows = await db.appointment.groupBy({
    by: ["date", "status"],
    where: { doctorId, date: { gte: dayToDb(from), lte: dayToDb(to) }, status: { not: "CANCELLED" } },
    _count: true,
  });
  const days: DayCount[] = Array.from({ length: 14 }, (_, i) => addDays(from, i)).map((day) => {
    const ofDay = rows.filter((row) => dbToDay(row.date) === day);
    return {
      day,
      booked: ofDay.reduce((sum, row) => sum + row._count, 0),
      seen: ofDay.find((row) => row.status === "DONE")?._count ?? 0,
    };
  });
  return { past: days.slice(0, 7), next: days.slice(7) };
}

/** Each doctor's sessions today; empty when they are off or on leave. */
export async function doctorsToday() {
  const date = dayToDb(today());
  const doctors = await db.user.findMany({
    where: { role: "DOCTOR", active: true },
    select: {
      id: true, name: true, speciality: true,
      hours: { where: { weekdays: { has: weekdayOf(today()) } }, orderBy: { session: "asc" } },
      leaves: { where: { date }, select: { date: true } },
    },
    orderBy: { name: "asc" },
  });
  return doctors.map(({ leaves, hours, ...doctor }) => ({
    ...doctor, onLeave: leaves.length > 0, hours: leaves.length > 0 ? [] : hours,
  }));
}

export function latestPatients() {
  return db.patient.findMany({
    select: { id: true, number: true, name: true, createdAt: true },
    orderBy: { number: "desc" },
    take: 5,
  });
}

/** What an admin still has to do before the front desk can book anyone. */
export async function setupSteps() {
  const [doctors, withHours, patients] = await Promise.all([
    db.user.count({ where: { role: "DOCTOR", active: true } }),
    db.user.count({ where: { role: "DOCTOR", active: true, hours: { some: {} } } }),
    db.patient.count(),
  ]);
  return [
    { label: "Add a doctor", help: "Create a staff account with the Doctor role.", href: "/staff", done: doctors > 0 },
    { label: "Set doctor hours", help: "Choose the days, times and patient limit.", href: "/appointments/hours", done: withHours > 0 },
    { label: "Register a patient", help: "Then book their first appointment.", href: "/patients/new", done: patients > 0 },
  ];
}
