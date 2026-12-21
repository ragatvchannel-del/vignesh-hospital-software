"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { Prisma } from "@/generated/prisma/client";
import { writeAudit } from "@/lib/audit";
import { addDays, atClock, dayToDb, dbToDay, formatClock, formatDay, inputToMinutes, isDay, minutesOf, today, weekdayOf } from "@/lib/dates";
import { db } from "@/lib/db";
import { requireModule } from "@/lib/session";
import { dayRange, LEAVE_BACKDATE_DAYS, LEAVE_LABELS, LEAVE_TYPES, lateBy, MANAGE_ROLES, MAX_LEAVE_DAYS } from "./rules";

export type AttendanceState = { error?: string; success?: string; values?: Record<string, string> } | undefined;

const id = z.string().min(1).max(50);
const day = z.string().refine(isDay, "Choose a valid date.");
const time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Enter a time such as 09:00.");
const isDuplicate = (error: unknown) => error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002";

const refresh = () => {
  revalidatePath("/attendance", "layout");
  revalidatePath("/dashboard");
};

/* Check in and out: the time is always the server's, never typed. */

export async function checkIn(): Promise<AttendanceState> {
  const user = await requireModule("attendance");
  const now = new Date();
  const date = today();
  const shift = (await db.user.findUnique({ where: { id: user.id }, select: { shift: true } }))?.shift;
  const late = lateBy(shift?.active ? shift : null, weekdayOf(date), minutesOf(now));
  try {
    await db.$transaction(async (tx) => {
      const saved = await tx.attendance.create({ data: { userId: user.id, date: dayToDb(date), checkInAt: now, lateMinutes: late } });
      await writeAudit(tx, { userId: user.id, action: "attendance.check-in", entity: "Attendance", entityId: saved.id, details: { date, lateMinutes: late } });
    });
  } catch (error) {
    if (isDuplicate(error)) return { error: "You have already checked in today." };
    throw error;
  }
  refresh();
  return { success: `Checked in at ${formatClock(now)}${late ? `, ${late} min late` : ""}.` };
}

export async function checkOut(): Promise<AttendanceState> {
  const user = await requireModule("attendance");
  const now = new Date();
  const row = await db.attendance.findUnique({ where: { userId_date: { userId: user.id, date: dayToDb(today()) } } });
  if (!row) return { error: "Check in first." };
  if (row.checkOutAt) return { error: `You checked out at ${formatClock(row.checkOutAt)}. Ask an admin to correct it if that is wrong.` };
  await db.$transaction(async (tx) => {
    const { count } = await tx.attendance.updateMany({ where: { id: row.id, checkOutAt: null }, data: { checkOutAt: now } });
    if (count) await writeAudit(tx, { userId: user.id, action: "attendance.check-out", entity: "Attendance", entityId: row.id });
  });
  refresh();
  return { success: `Checked out at ${formatClock(now)}.` };
}

/* Leave requests */

const leaveSchema = z
  .object({
    type: z.enum(LEAVE_TYPES, "Choose the type of leave."),
    from: day,
    to: day,
    reason: z.string().trim().min(3, "Enter the reason for the leave.").max(300, "Keep the reason under 300 characters."),
  })
  .refine((v) => v.from <= v.to, "The last day must be on or after the first day.");

export async function requestLeave(_: AttendanceState, form: FormData): Promise<AttendanceState> {
  const user = await requireModule("attendance");
  const raw = Object.fromEntries(form) as Record<string, string>;
  const parsed = leaveSchema.safeParse(raw);
  if (!parsed.success) return { error: parsed.error.issues[0].message, values: raw };
  const { type, from, to, reason } = parsed.data;
  if (from < addDays(today(), -LEAVE_BACKDATE_DAYS)) return { error: `Leave can be asked for at most ${LEAVE_BACKDATE_DAYS} days afterwards.`, values: raw };
  if (dayRange(from, to).length > MAX_LEAVE_DAYS) return { error: `Ask for at most ${MAX_LEAVE_DAYS} days at a time.`, values: raw };

  const overlap = await db.leaveRequest.findFirst({
    where: { userId: user.id, status: { in: ["PENDING", "APPROVED"] }, fromDate: { lte: dayToDb(to) }, toDate: { gte: dayToDb(from) } },
  });
  if (overlap) return { error: `You already asked for leave from ${formatDay(dbToDay(overlap.fromDate))} to ${formatDay(dbToDay(overlap.toDate))}.`, values: raw };

  await db.$transaction(async (tx) => {
    const saved = await tx.leaveRequest.create({ data: { userId: user.id, type, fromDate: dayToDb(from), toDate: dayToDb(to), reason } });
    await writeAudit(tx, { userId: user.id, action: "leave.request", entity: "LeaveRequest", entityId: saved.id, details: { type, from, to } });
  });
  refresh();
  return { success: "Leave request sent. You will see here when it is approved." };
}

export async function withdrawLeave(_: AttendanceState, form: FormData): Promise<AttendanceState> {
  const user = await requireModule("attendance");
  const requestId = id.safeParse(form.get("id"));
  if (!requestId.success) return { error: "This request could not be found." };
  const done = await db.$transaction(async (tx) => {
    const { count } = await tx.leaveRequest.updateMany({ where: { id: requestId.data, userId: user.id, status: "PENDING" }, data: { status: "CANCELLED" } });
    if (count) await writeAudit(tx, { userId: user.id, action: "leave.withdraw", entity: "LeaveRequest", entityId: requestId.data });
    return count > 0;
  });
  refresh();
  return done ? { success: "Request withdrawn." } : { error: "Only a request still waiting for approval can be withdrawn." };
}

const decideSchema = z.object({ id, decision: z.enum(["APPROVED", "REJECTED"]), note: z.string().trim().max(200) });

export async function decideLeave(_: AttendanceState, form: FormData): Promise<AttendanceState> {
  const admin = await requireModule("attendance", MANAGE_ROLES);
  const parsed = decideSchema.safeParse(Object.fromEntries(form));
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const { decision, note } = parsed.data;
  if (decision === "REJECTED" && note.length < 3) return { error: "Say why the leave is not approved." };

  const result = await db.$transaction(async (tx) => {
    const request = await tx.leaveRequest.findUnique({ where: { id: parsed.data.id }, include: { user: { select: { id: true, name: true, role: true } } } });
    if (!request || request.status !== "PENDING") return { error: "This request has already been decided or withdrawn." };
    if (request.userId === admin.id) return { error: "Another admin has to decide your own leave." };
    await tx.leaveRequest.update({
      where: { id: request.id },
      data: { status: decision, decidedById: admin.id, decidedAt: new Date(), decisionNote: note || null },
    });
    // A doctor on approved leave cannot be booked on those days.
    if (decision === "APPROVED" && request.user.role === "DOCTOR") {
      for (const date of dayRange(dbToDay(request.fromDate), dbToDay(request.toDate))) {
        await tx.doctorLeave.upsert({
          where: { doctorId_date: { doctorId: request.userId, date: dayToDb(date) } },
          create: { doctorId: request.userId, date: dayToDb(date), reason: LEAVE_LABELS[request.type] },
          update: {},
        });
      }
    }
    await writeAudit(tx, {
      userId: admin.id, action: decision === "APPROVED" ? "leave.approve" : "leave.reject", entity: "LeaveRequest", entityId: request.id,
      details: { staff: request.user.name, from: dbToDay(request.fromDate), to: dbToDay(request.toDate), note },
    });
    return null;
  });
  if (result) return result;
  refresh();
  revalidatePath("/appointments", "layout");
  // The request leaves the waiting list, so the page itself shows what was decided.
  redirect(`/attendance/leave?decided=${parsed.data.id}`);
}

/* Corrections by an admin */

const correctSchema = z
  .object({
    userId: id,
    date: day,
    checkIn: z.union([z.literal(""), time]),
    checkOut: z.union([z.literal(""), time]),
    note: z.string().trim().min(3, "Enter why the day is corrected.").max(200),
  })
  .refine((v) => v.checkIn || !v.checkOut, "Enter the check-in time too.")
  .refine((v) => !v.checkIn || !v.checkOut || v.checkIn < v.checkOut, "Check-out must be after check-in.");

export async function correctDay(_: AttendanceState, form: FormData): Promise<AttendanceState> {
  const admin = await requireModule("attendance", MANAGE_ROLES);
  const raw = Object.fromEntries(form) as Record<string, string>;
  const parsed = correctSchema.safeParse(raw);
  if (!parsed.success) return { error: parsed.error.issues[0].message, values: raw };
  const { userId, date, checkIn, checkOut, note } = parsed.data;
  if (date > today()) return { error: "A day in the future cannot be corrected.", values: raw };
  const staff = await db.user.findUnique({ where: { id: userId }, select: { id: true, name: true, shift: true } });
  if (!staff) return { error: "This staff member could not be found." };
  const checkInAt = checkIn ? atClock(date, checkIn) : null;
  const checkOutAt = checkOut ? atClock(date, checkOut) : null;
  if ((checkInAt && checkInAt > new Date()) || (checkOutAt && checkOutAt > new Date())) return { error: "A time in the future cannot be entered.", values: raw };

  await db.$transaction(async (tx) => {
    const key = { userId_date: { userId, date: dayToDb(date) } };
    const before = await tx.attendance.findUnique({ where: key });
    if (!checkInAt) {
      if (before) await tx.attendance.delete({ where: { id: before.id } });
    } else {
      const lateMinutes = lateBy(staff.shift?.active ? staff.shift : null, weekdayOf(date), inputToMinutes(checkIn));
      const data = { checkInAt, checkOutAt, lateMinutes, editedById: admin.id, note };
      await tx.attendance.upsert({ where: key, create: { userId, date: dayToDb(date), ...data }, update: data });
    }
    await writeAudit(tx, {
      userId: admin.id, action: "attendance.correct", entity: "User", entityId: userId,
      details: { date, before: before && { checkInAt: before.checkInAt, checkOutAt: before.checkOutAt }, after: { checkIn, checkOut }, note },
    });
  });
  refresh();
  return { success: checkInAt ? `Saved ${staff.name}'s day.` : `${staff.name} is marked absent on ${formatDay(date)}.` };
}

/* Shifts and holidays */

const shiftSchema = z
  .object({
    name: z.string().trim().min(2, "Enter the shift's name.").max(40),
    start: time,
    end: time,
    weekdays: z.array(z.coerce.number().int().min(0).max(6)).min(1, "Tick the working days."),
    graceMinutes: z.coerce.number("Enter the grace minutes.").int().min(0).max(120, "Grace is at most 120 minutes."),
    active: z.enum(["true", "false"]).default("true"),
  })
  .refine((v) => v.start < v.end, "The shift must end after it starts. Night shifts are not supported yet.");

export async function saveShift(_: AttendanceState, form: FormData): Promise<AttendanceState> {
  const admin = await requireModule("attendance", MANAGE_ROLES);
  const raw = { ...Object.fromEntries(form), weekdays: form.getAll("weekdays") };
  const parsed = shiftSchema.safeParse(raw);
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const { name, start, end, weekdays, graceMinutes, active } = parsed.data;
  const data = { name, startMinute: inputToMinutes(start), endMinute: inputToMinutes(end), weekdays, graceMinutes, active: active === "true" };
  const shiftId = String(form.get("id") ?? "");
  const before = shiftId ? await db.shift.findUnique({ where: { id: shiftId } }) : null;
  if (shiftId && !before) return { error: "This shift could not be found." };
  try {
    await db.$transaction(async (tx) => {
      const saved = before ? await tx.shift.update({ where: { id: before.id }, data }) : await tx.shift.create({ data });
      await writeAudit(tx, {
        userId: admin.id, action: before ? "shift.update" : "shift.add", entity: "Shift", entityId: saved.id,
        details: before ? { before, after: saved } : saved,
      });
    });
  } catch (error) {
    if (isDuplicate(error)) return { error: `A shift named "${name}" already exists.` };
    throw error;
  }
  refresh();
  return { success: before ? "Saved. Days already recorded are not changed." : `${name} shift added.` };
}

export async function assignShift(_: AttendanceState, form: FormData): Promise<AttendanceState> {
  const admin = await requireModule("attendance", MANAGE_ROLES);
  const parsed = z.object({ userId: id, shiftId: z.string().max(50) }).safeParse(Object.fromEntries(form));
  if (!parsed.success) return { error: "Choose a shift." };
  const { userId, shiftId } = parsed.data;
  if (shiftId && !(await db.shift.findFirst({ where: { id: shiftId, active: true } }))) return { error: "Choose a shift that is in use." };
  await db.$transaction(async (tx) => {
    await tx.user.update({ where: { id: userId }, data: { shiftId: shiftId || null } });
    await writeAudit(tx, { userId: admin.id, action: "shift.assign", entity: "User", entityId: userId, details: { shiftId: shiftId || null } });
  });
  refresh();
  return { success: "Saved." };
}

const holidaySchema = z.object({ date: day, name: z.string().trim().min(2, "Enter the holiday's name.").max(60) });

export async function addHoliday(_: AttendanceState, form: FormData): Promise<AttendanceState> {
  const admin = await requireModule("attendance", MANAGE_ROLES);
  const raw = Object.fromEntries(form) as Record<string, string>;
  const parsed = holidaySchema.safeParse(raw);
  if (!parsed.success) return { error: parsed.error.issues[0].message, values: raw };
  const { date, name } = parsed.data;
  await db.$transaction(async (tx) => {
    await tx.holiday.upsert({ where: { date: dayToDb(date) }, create: { date: dayToDb(date), name }, update: { name } });
    await writeAudit(tx, { userId: admin.id, action: "holiday.add", entity: "Holiday", entityId: date, details: { name } });
  });
  refresh();
  return { success: `${name} on ${formatDay(date)} added.` };
}

export async function removeHoliday(form: FormData) {
  const admin = await requireModule("attendance", MANAGE_ROLES);
  const date = day.parse(form.get("date"));
  await db.$transaction(async (tx) => {
    await tx.holiday.deleteMany({ where: { date: dayToDb(date) } });
    await writeAudit(tx, { userId: admin.id, action: "holiday.remove", entity: "Holiday", entityId: date });
  });
  refresh();
}
