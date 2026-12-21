import "server-only";
import type { LeaveType } from "@/generated/prisma/enums";
import { dayToDb, dbToDay, toDay, today, weekdayOf } from "@/lib/dates";
import { db } from "@/lib/db";
import { dayRange, monthEnd, monthStart, workedMinutes } from "./rules";

export type DayStatus = "PRESENT" | "LATE" | "LEAVE" | "HOLIDAY" | "OFF" | "ABSENT" | "NOT_IN" | "NO_SHIFT" | "FUTURE" | "NOT_TRACKED";

type Shift = { id: string; name: string; startMinute: number; endMinute: number; weekdays: number[]; graceMinutes: number; active: boolean };
type Row = { checkInAt: Date; checkOutAt: Date | null; lateMinutes: number; note: string | null; editedById: string | null };
type Leave = { fromDate: Date; toDate: Date; type: LeaveType };

export type DayEntry = { day: string; status: DayStatus; row: Row | null; leave: LeaveType | null; holiday: string | null };

/** What a day was for one person, from their record, leave, holidays and shift. */
function dayStatus(day: string, now: string, startsOn: string | null, shift: Shift | null, row: Row | undefined, leave: Leave | undefined, holiday: string | undefined): DayStatus {
  if (row) return row.lateMinutes > 0 ? "LATE" : "PRESENT";
  // Holidays and weekly offs are never counted as leave or absence.
  const offDuty = shift && (holiday || !shift.weekdays.includes(weekdayOf(day)));
  if (leave && !offDuty) return "LEAVE";
  // Before the person joined, or before anyone used attendance, nothing else is counted.
  if (day > now) return "FUTURE";
  if (!startsOn || day < startsOn) return "NOT_TRACKED";
  if (shift && holiday) return "HOLIDAY";
  if (offDuty) return "OFF";
  if (!shift) return "NO_SHIFT";
  return day === now ? "NOT_IN" : "ABSENT";
}

const usableShift = (shift: Shift | null) => (shift?.active ? shift : null);

/** Every person's days between two dates, with totals. */
async function recordsBetween(from: string, to: string, userId?: string) {
  const [fromDb, toDb] = [dayToDb(from), dayToDb(to)];
  const [users, rows, leaves, holidays] = await Promise.all([
    db.user.findMany({
      where: {
        ...(userId ? { id: userId } : { OR: [{ active: true }, { attendances: { some: { date: { gte: fromDb, lte: toDb } } } }] }),
      },
      select: { id: true, name: true, role: true, active: true, shift: true, createdAt: true },
      orderBy: { name: "asc" },
    }),
    db.attendance.findMany({ where: { date: { gte: fromDb, lte: toDb }, ...(userId && { userId }) } }),
    db.leaveRequest.findMany({
      where: { status: "APPROVED", fromDate: { lte: toDb }, toDate: { gte: fromDb }, ...(userId && { userId }) },
      select: { userId: true, fromDate: true, toDate: true, type: true },
    }),
    db.holiday.findMany({ where: { date: { gte: fromDb, lte: toDb } } }),
  ]);
  const first = await db.attendance.findFirst({ orderBy: { date: "asc" }, select: { date: true } });
  const trackingFrom = first ? dbToDay(first.date) : null;
  const now = today();
  const holidayOn = new Map(holidays.map((h) => [dbToDay(h.date), h.name]));
  const days = dayRange(from, to);

  return users.map((user) => {
    const shift = usableShift(user.shift);
    const mine = new Map(rows.filter((r) => r.userId === user.id).map((r) => [dbToDay(r.date), r]));
    const myLeaves = leaves.filter((l) => l.userId === user.id);
    const joined = toDay(user.createdAt);
    const startsOn = trackingFrom && (joined > trackingFrom ? joined : trackingFrom);
    const entries: DayEntry[] = days.map((day) => {
      const leave = myLeaves.find((l) => dbToDay(l.fromDate) <= day && day <= dbToDay(l.toDate));
      const row = mine.get(day);
      return { day, status: dayStatus(day, now, startsOn, shift, row, leave, holidayOn.get(day)), row: row ?? null, leave: leave?.type ?? null, holiday: holidayOn.get(day) ?? null };
    });
    const count = (...statuses: DayStatus[]) => entries.filter((e) => statuses.includes(e.status)).length;
    return {
      ...user,
      shift,
      entries,
      totals: {
        present: count("PRESENT", "LATE"),
        late: count("LATE"),
        leave: count("LEAVE"),
        absent: count("ABSENT"),
        holidays: count("HOLIDAY"),
        minutes: entries.reduce((sum, e) => sum + (e.row ? workedMinutes(e.row.checkInAt, e.row.checkOutAt) : 0), 0),
        openDays: entries.filter((e) => e.row && !e.row.checkOutAt && e.day < now).length,
      },
    };
  });
}

export type PersonRecord = Awaited<ReturnType<typeof recordsBetween>>[number];

export const monthRecords = (month: string, userId?: string) => recordsBetween(monthStart(month), monthEnd(month), userId);

export async function teamToday() {
  const now = today();
  const people = await recordsBetween(now, now);
  return people.filter((person) => person.active).map(({ entries, ...person }) => ({ ...person, today: entries[0] }));
}

export async function myToday(userId: string) {
  const [person] = await recordsBetween(today(), today(), userId);
  return { shift: person.shift, today: person.entries[0] };
}

const leaveInclude = {
  user: { select: { id: true, name: true, role: true } },
  decidedBy: { select: { name: true } },
} as const;

export const myLeaves = (userId: string) =>
  db.leaveRequest.findMany({ where: { userId }, include: leaveInclude, orderBy: { fromDate: "desc" }, take: 30 });

export const pendingLeaves = () =>
  db.leaveRequest.findMany({ where: { status: "PENDING" }, include: leaveInclude, orderBy: { fromDate: "asc" } });

export const decidedLeaves = () =>
  db.leaveRequest.findMany({ where: { status: { not: "PENDING" } }, include: leaveInclude, orderBy: { createdAt: "desc" }, take: 50 });

export type LeaveRow = Awaited<ReturnType<typeof myLeaves>>[number];
