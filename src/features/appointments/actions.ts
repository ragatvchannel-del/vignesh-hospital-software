"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import type { Prisma } from "@/generated/prisma/client";
import { writeAudit } from "@/lib/audit";
import { addDays, dayToDb, dbToDay, inputToMinutes, isDay, today } from "@/lib/dates";
import { db } from "@/lib/db";
import { requireModule } from "@/lib/session";
import { bookSlot } from "./book";
import { canCancel, nextSteps, SESSION_LABELS, SESSIONS, STATUSES } from "./status";

export type ActionState = { error?: string; success?: string; values?: Record<string, string> } | undefined;

const MAX_DAYS_AHEAD = 180;
const day = z.string().refine(isDay, "Choose a valid date.");
const id = z.string().min(1).max(50);

const bookingSchema = z.object({
  patientId: id,
  doctorId: id,
  date: day,
  session: z.enum(SESSIONS, "Choose a session."),
  reason: z.string().trim().max(200, "Keep the reason under 200 characters."),
});

export async function bookAppointment(_: ActionState, form: FormData): Promise<ActionState> {
  const user = await requireModule("appointments", ["ADMIN", "RECEPTION"]);
  const values = { reason: String(form.get("reason") ?? "") };
  const parsed = bookingSchema.safeParse(Object.fromEntries(form));
  if (!parsed.success) return { error: parsed.error.issues[0].message, values };
  const { patientId, doctorId, date, session, reason } = parsed.data;
  if (date < today()) return { error: "That date has passed. Choose today or later.", values };
  if (date > addDays(today(), MAX_DAYS_AHEAD)) return { error: `Book at most ${MAX_DAYS_AHEAD} days ahead.`, values };
  const online = form.get("online") === "yes";
  const arrived = !online && date === today() && form.get("arrived") === "yes";

  const result = await db.$transaction(async (tx) => {
    const booked = await bookSlot(tx, { patientId, doctorId, date, session, reason: reason || null, mode: online ? "ONLINE" : "CLINIC", arrived, userId: user.id });
    if ("error" in booked || !online) return booked;
    // The patient pays the online consultation fee on the join page before they can join.
    const settings = await tx.hospitalSettings.findUnique({ where: { id: 1 }, select: { onlineFeePaise: true } });
    if (settings && settings.onlineFeePaise > 0) {
      await tx.appointment.update({ where: { id: booked.appointment.id }, data: { feeStatus: "UNPAID", feePaise: settings.onlineFeePaise } });
    }
    return booked;
  });
  if ("error" in result) return { error: result.error, values };
  // An online visit opens on its own page, where the join link is sent.
  redirect(online ? `/appointments/${result.appointment.id}?booked=online` : `/appointments?date=${date}`);
}

const statusSchema = z.object({ id, from: z.enum(STATUSES), to: z.enum(STATUSES) });

/** Doctors may only touch their own appointments. */
async function findOwn(appointmentId: string, user: { id: string; role: string }) {
  return db.appointment.findFirst({
    where: { id: appointmentId, ...(user.role === "DOCTOR" && { doctorId: user.id }) },
    select: { id: true, status: true, date: true, startedAt: true },
  });
}

const CHANGED = "Someone else has just updated this appointment. Check it and try again.";

export async function moveAppointment(_: ActionState, form: FormData): Promise<ActionState> {
  const user = await requireModule("appointments");
  const parsed = statusSchema.safeParse(Object.fromEntries(form));
  if (!parsed.success) return { error: "That step is not possible." };
  const { from, to } = parsed.data;
  const found = await findOwn(parsed.data.id, user);
  if (!found) return { error: "This appointment could not be found." };
  revalidatePath("/appointments", "layout");
  if (found.status !== from) return { error: CHANGED };
  if (!nextSteps(from, dbToDay(found.date), today()).some((step) => step.to === to)) return { error: "That step is not possible." };

  const now = new Date();
  const moved = await db.$transaction(async (tx) => {
    const { count } = await tx.appointment.updateMany({
      where: { id: found.id, status: from },
      data: {
        status: to,
        ...(to === "WAITING" && from !== "IN_CONSULTATION" && { arrivedAt: now }),
        ...(to === "WAITING" && { startedAt: null }),
        ...(to === "IN_CONSULTATION" && { startedAt: found.startedAt ?? now, finishedAt: null }),
        ...(to === "DONE" && { finishedAt: now }),
      },
    });
    if (count === 0) return false;
    await writeAudit(tx, {
      userId: user.id, action: "appointment.status", entity: "Appointment", entityId: found.id, details: { from, to },
    });
    return true;
  });
  return moved ? undefined : { error: CHANGED };
}

const cancelSchema = z.object({ id, reason: z.string().trim().min(3, "Enter why it is cancelled.").max(200) });

export async function cancelAppointment(_: ActionState, form: FormData): Promise<ActionState> {
  const user = await requireModule("appointments");
  const parsed = cancelSchema.safeParse(Object.fromEntries(form));
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const found = await findOwn(parsed.data.id, user);
  if (!found) return { error: "This appointment could not be found." };
  revalidatePath("/appointments", "layout");
  if (!canCancel(found.status)) return { error: "This appointment can no longer be cancelled." };

  const cancelled = await db.$transaction(async (tx) => {
    const { count } = await tx.appointment.updateMany({
      where: { id: found.id, status: found.status },
      data: { status: "CANCELLED", cancelReason: parsed.data.reason },
    });
    if (count === 0) return false;
    await writeAudit(tx, {
      userId: user.id, action: "appointment.cancel", entity: "Appointment", entityId: found.id,
      details: { from: found.status, reason: parsed.data.reason },
    });
    return true;
  });
  return cancelled ? undefined : { error: CHANGED };
}

const notesSchema = z.object({
  id,
  diagnosis: z.string().trim().max(500, "Keep the diagnosis under 500 characters."),
  doctorNotes: z.string().trim().max(5000, "Keep the notes under 5000 characters."),
});

export async function saveNotes(_: ActionState, form: FormData): Promise<ActionState> {
  const user = await requireModule("appointments", ["DOCTOR"]);
  const values = { diagnosis: String(form.get("diagnosis") ?? ""), doctorNotes: String(form.get("doctorNotes") ?? "") };
  const parsed = notesSchema.safeParse(Object.fromEntries(form));
  if (!parsed.success) return { error: parsed.error.issues[0].message, values };
  const { diagnosis, doctorNotes } = parsed.data;
  const before = await db.appointment.findFirst({
    where: { id: parsed.data.id, doctorId: user.id, status: { in: ["IN_CONSULTATION", "DONE"] } },
    select: { id: true, diagnosis: true, doctorNotes: true },
  });
  if (!before) return { error: "Call the patient in before writing notes.", values };

  await db.$transaction(async (tx) => {
    await tx.appointment.update({
      where: { id: before.id },
      data: { diagnosis: diagnosis || null, doctorNotes: doctorNotes || null },
    });
    await writeAudit(tx, {
      userId: user.id, action: "appointment.notes", entity: "Appointment", entityId: before.id,
      details: { before: { diagnosis: before.diagnosis, doctorNotes: before.doctorNotes }, after: { diagnosis, doctorNotes } },
    });
  });
  revalidatePath(`/appointments/${before.id}`);
  return { success: "Notes saved.", values };
}

const time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Enter the start and end times.");
const hoursSchema = z
  .object({
    start: time,
    end: time,
    maxPatients: z.coerce.number("Enter the patient limit.").int().min(1, "The patient limit must be at least 1.").max(500, "The patient limit is too high."),
    weekdays: z.array(z.coerce.number().int().min(0).max(6)).min(1),
  })
  .refine((v) => v.start < v.end, "The end time must be after the start time.");

export async function saveHours(_: ActionState, form: FormData): Promise<ActionState> {
  const user = await requireModule("appointments", ["ADMIN"]);
  const doctor = await db.user.findFirst({ where: { id: String(form.get("doctorId")), role: "DOCTOR" }, select: { id: true } });
  if (!doctor) return { error: "This doctor could not be found." };
  const speciality = String(form.get("speciality") ?? "").trim().slice(0, 80) || null;

  const rows: Prisma.DoctorHoursCreateManyInput[] = [];
  for (const session of SESSIONS) {
    const weekdays = form.getAll(`${session}.weekdays`);
    if (weekdays.length === 0) continue; // no days ticked means no session
    const parsed = hoursSchema.safeParse({
      start: form.get(`${session}.start`), end: form.get(`${session}.end`),
      maxPatients: form.get(`${session}.maxPatients`), weekdays,
    });
    if (!parsed.success) return { error: `${SESSION_LABELS[session]}: ${parsed.error.issues[0].message}` };
    rows.push({
      doctorId: doctor.id, session, weekdays: parsed.data.weekdays, maxPatients: parsed.data.maxPatients,
      startMinute: inputToMinutes(parsed.data.start), endMinute: inputToMinutes(parsed.data.end),
    });
  }

  await db.$transaction(async (tx) => {
    await tx.user.update({ where: { id: doctor.id }, data: { speciality } });
    await tx.doctorHours.deleteMany({ where: { doctorId: doctor.id } });
    await tx.doctorHours.createMany({ data: rows });
    await writeAudit(tx, {
      userId: user.id, action: "doctor.hours", entity: "User", entityId: doctor.id, details: { speciality, hours: rows as Prisma.InputJsonValue },
    });
  });
  revalidatePath("/appointments", "layout");
  return { success: "Saved. Existing appointments are not changed." };
}

const leaveSchema = z.object({ doctorId: id, date: day, reason: z.string().trim().max(200).optional() });

export async function addLeave(_: ActionState, form: FormData): Promise<ActionState> {
  const user = await requireModule("appointments", ["ADMIN"]);
  const parsed = leaveSchema.safeParse(Object.fromEntries(form));
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const { doctorId, reason } = parsed.data;
  if (parsed.data.date < today()) return { error: "Choose today or a later date." };
  const date = dayToDb(parsed.data.date);
  const doctor = await db.user.findFirst({ where: { id: doctorId, role: "DOCTOR" }, select: { id: true } });
  if (!doctor) return { error: "This doctor could not be found." };

  await db.$transaction(async (tx) => {
    await tx.doctorLeave.upsert({
      where: { doctorId_date: { doctorId, date } },
      create: { doctorId, date, reason: reason || null },
      update: { reason: reason || null },
    });
    await writeAudit(tx, {
      userId: user.id, action: "doctor.leave-add", entity: "User", entityId: doctorId, details: { date: parsed.data.date },
    });
  });
  revalidatePath("/appointments", "layout");
  const booked = await db.appointment.count({ where: { doctorId, date, status: { in: ["BOOKED", "WAITING"] } } });
  return {
    success: booked
      ? `Leave added. ${booked} ${booked === 1 ? "patient is" : "patients are"} already booked on that day. Call them and cancel those appointments.`
      : "Leave added.",
  };
}

export async function removeLeave(form: FormData) {
  const user = await requireModule("appointments", ["ADMIN"]);
  const { doctorId, date } = leaveSchema.parse(Object.fromEntries(form));
  await db.$transaction(async (tx) => {
    await tx.doctorLeave.deleteMany({ where: { doctorId, date: dayToDb(date) } });
    await writeAudit(tx, {
      userId: user.id, action: "doctor.leave-remove", entity: "User", entityId: doctorId, details: { date },
    });
  });
  revalidatePath("/appointments", "layout");
}
