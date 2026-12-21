import type { LeaveStatus, LeaveType, Role } from "@/generated/prisma/enums";
import { addDays, dbToDay, formatDay } from "@/lib/dates";

/** Approving leave, correcting days, shifts and holidays. */
export const MANAGE_ROLES: Role[] = ["ADMIN"];
/** The monthly report, used for salaries. */
export const REPORT_ROLES: Role[] = ["ADMIN", "ACCOUNTS"];

export const LEAVE_LABELS: Record<LeaveType, string> = {
  CASUAL: "Casual leave",
  SICK: "Sick leave",
  EARNED: "Earned leave",
  UNPAID: "Unpaid leave",
  OTHER: "Other",
};
export const LEAVE_TYPES = Object.keys(LEAVE_LABELS) as LeaveType[];

export const LEAVE_STATUS_STYLES: Record<LeaveStatus, [string, string]> = {
  PENDING: ["Waiting for approval", "bg-wait-soft text-wait"],
  APPROVED: ["Approved", "bg-brand-soft text-brand-dark"],
  REJECTED: ["Not approved", "bg-danger-soft text-danger"],
  CANCELLED: ["Withdrawn", "bg-neutral-soft text-muted"],
};

export const MAX_LEAVE_DAYS = 60;
/** Sick leave is often asked for afterwards. */
export const LEAVE_BACKDATE_DAYS = 30;

type ShiftTimes = { startMinute: number; graceMinutes: number; weekdays: number[] };

/** Minutes late, or 0 when on time, off duty that day, or without a shift. */
export function lateBy(shift: ShiftTimes | null, weekday: number, minute: number) {
  if (!shift || !shift.weekdays.includes(weekday)) return 0;
  return minute > shift.startMinute + shift.graceMinutes ? minute - shift.startMinute : 0;
}

export function formatDuration(minutes: number) {
  const hours = Math.floor(minutes / 60);
  return hours ? `${hours} h${minutes % 60 ? ` ${minutes % 60} min` : ""}` : `${minutes} min`;
}

export const workedMinutes = (inAt: Date, outAt: Date | null) =>
  outAt ? Math.max(0, Math.round((outAt.getTime() - inAt.getTime()) / 60_000)) : 0;

/** Whole days from one date to another, both included. */
export const daysBetween = (from: Date, to: Date) => Math.round((to.getTime() - from.getTime()) / 86_400_000) + 1;

export function dayRange(from: string, to: string) {
  const days: string[] = [];
  for (let day = from; day <= to; day = addDays(day, 1)) days.push(day);
  return days;
}

/** "2026-12" for a day in December 2026. */
export const monthOf = (day: string) => day.slice(0, 7);
export const isMonth = (value: unknown): value is string => typeof value === "string" && /^20\d{2}-(0[1-9]|1[0-2])$/.test(value);
export const monthStart = (month: string) => `${month}-01`;
export function monthEnd(month: string) {
  const [year, m] = month.split("-").map(Number);
  return addDays(m === 12 ? `${year + 1}-01-01` : `${year}-${String(m + 1).padStart(2, "0")}-01`, -1);
}
export const shiftMonth = (month: string, by: number) => monthOf(addDays(by < 0 ? monthStart(month) : monthEnd(month), by));
export const formatMonth = (month: string) => formatDay(monthStart(month), { month: "long", year: "numeric" });

export function formatLeaveDates(from: Date, to: Date) {
  const [a, b] = [dbToDay(from), dbToDay(to)];
  return a === b ? formatDay(a) : `${formatDay(a, { day: "numeric", month: "short" })} to ${formatDay(b)}`;
}
