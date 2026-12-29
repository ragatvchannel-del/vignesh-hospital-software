"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { writeAudit } from "@/lib/audit";
import { addDays, dayToDb, dbToDay, formatDay, formatMinutes, hasPassed, inputToMinutes, isDay, today } from "@/lib/dates";
import { db } from "@/lib/db";
import { requireModule } from "@/lib/session";
import { EVENING_FROM, OPEN_DAYS_AHEAD } from "./rules";

export type TimesState = { error?: string; success?: string } | undefined;

const time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Enter the start and end times.");
const schema = z.object({
  doctorId: z.string().min(1).max(50),
  dates: z.array(z.string().refine(isDay, "Choose a valid date.")).min(1, "Click at least one date."),
  start: time,
  end: time,
  maxPatients: z.coerce.number("Enter the patient limit.").int("Enter a whole number of patients.").min(1, "The patient limit must be at least 1.").max(500, "The patient limit is too high."),
});

const short = (day: string) => formatDay(day, { day: "numeric", month: "short" });

/** Doctors open their own times; admins open anyone's. */
async function requireOwnTimes(doctorId: string) {
  const user = await requireModule("consultation", ["ADMIN", "DOCTOR"]);
  if (user.role === "DOCTOR" && user.id !== doctorId) return { user, doctor: null };
  return { user, doctor: await db.user.findFirst({ where: { id: doctorId, role: "DOCTOR", active: true }, select: { id: true } }) };
}

export async function openOnlineTimes(_: TimesState, form: FormData): Promise<TimesState> {
  const parsed = schema.safeParse({ ...Object.fromEntries(form), dates: form.getAll("dates") });
  const { user, doctor } = await requireOwnTimes(String(form.get("doctorId") ?? ""));
  if (!doctor) return { error: "This doctor could not be found." };
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const { maxPatients } = parsed.data;
  const dates = [...new Set(parsed.data.dates)].sort();
  const startMinute = inputToMinutes(parsed.data.start);
  const endMinute = inputToMinutes(parsed.data.end);
  if (endMinute <= startMinute) return { error: "The end time must be after the start time." };
  if (dates[0] < today() || dates[dates.length - 1] > addDays(today(), OPEN_DAYS_AHEAD)) return { error: "Choose dates from the calendar shown." };
  if (hasPassed(dates[0], endMinute)) return { error: "That time has already passed today. Choose a later time or untick today." };
  const session = startMinute < EVENING_FROM ? "MORNING" : "EVENING";
  const days = dates.map(dayToDb);

  const leave = await db.doctorLeave.findFirst({ where: { doctorId: doctor.id, date: { in: days } }, orderBy: { date: "asc" } });
  if (leave) return { error: `The doctor is on leave on ${short(dbToDay(leave.date))}. Untick that date, or remove the leave first.` };
  const clash = await db.onlineHours.findFirst({
    where: { doctorId: doctor.id, date: { in: days }, session: { not: session }, startMinute: { lt: endMinute }, endMinute: { gt: startMinute } },
    orderBy: { date: "asc" },
  });
  if (clash) {
    return { error: `${short(dbToDay(clash.date))} already has ${formatMinutes(clash.startMinute)} to ${formatMinutes(clash.endMinute)}, which overlaps this time.` };
  }

  await db.$transaction(async (tx) => {
    for (const date of days) {
      await tx.onlineHours.upsert({
        where: { doctorId_date_session: { doctorId: doctor.id, date, session } },
        create: { doctorId: doctor.id, date, session, startMinute, endMinute, maxPatients },
        update: { startMinute, endMinute, maxPatients },
      });
    }
    await writeAudit(tx, {
      userId: user.id, action: "doctor.online-open", entity: "User", entityId: doctor.id, details: { dates, startMinute, endMinute, maxPatients },
    });
  });
  revalidatePath("/consultation", "layout");
  const booked = await db.appointment.count({
    where: { doctorId: doctor.id, date: { in: days }, session, mode: "ONLINE", status: { in: ["BOOKED", "WAITING"] } },
  });
  return {
    success: `Open on ${dates.map(short).join(", ")}: ${formatMinutes(startMinute)} to ${formatMinutes(endMinute)}.${
      booked ? ` ${booked} ${booked === 1 ? "patient is" : "patients are"} already booked there. If the time changed, tell them.` : ""}`,
  };
}

export async function closeOnlineTime(_: TimesState, form: FormData): Promise<TimesState> {
  const parsed = z.object({ doctorId: z.string(), date: z.string().refine(isDay), session: z.enum(["MORNING", "EVENING"]) }).safeParse(Object.fromEntries(form));
  if (!parsed.success) return { error: "This time could not be found." };
  const { date, session } = parsed.data;
  const { user, doctor } = await requireOwnTimes(parsed.data.doctorId);
  if (!doctor) return { error: "This doctor could not be found." };
  const where = { doctorId: doctor.id, date: dayToDb(date), session };
  const booked = await db.$transaction(async (tx) => {
    // The same lock as booking, so nobody books while it closes.
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`${doctor.id}:${date}`}, 0))`;
    const count = await tx.appointment.count({ where: { ...where, mode: "ONLINE", status: { in: ["BOOKED", "WAITING", "IN_CONSULTATION"] } } });
    if (count > 0) return count;
    await tx.onlineHours.deleteMany({ where });
    await writeAudit(tx, { userId: user.id, action: "doctor.online-close", entity: "User", entityId: doctor.id, details: { date, session } });
    return 0;
  });
  if (booked) return { error: `${booked} ${booked === 1 ? "patient is" : "patients are"} booked in this time. Cancel or finish those visits first.` };
  revalidatePath("/consultation", "layout");
}

/** Lets a patient who changed phones use their link again; the old phone stops working. */
export async function resetJoinLink(_: TimesState, form: FormData): Promise<TimesState> {
  const user = await requireModule("appointments");
  const visit = await db.appointment.findFirst({
    where: { id: String(form.get("appointmentId") ?? ""), mode: "ONLINE", ...(user.role === "DOCTOR" && { doctorId: user.id }) },
    select: { id: true },
  });
  if (!visit) return { error: "This online appointment could not be found." };
  await db.$transaction(async (tx) => {
    await tx.appointment.update({ where: { id: visit.id }, data: { joinDevice: null } });
    await writeAudit(tx, { userId: user.id, action: "appointment.link-reset", entity: "Appointment", entityId: visit.id });
  });
  revalidatePath(`/appointments/${visit.id}`);
  return { success: "Link reset. The patient can open the same link on the new phone." };
}
