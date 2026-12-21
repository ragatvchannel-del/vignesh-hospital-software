import { Clock } from "lucide-react";
import Link from "next/link";
import type { LeaveStatus, Role } from "@/generated/prisma/enums";
import { formatClock, formatMinutes } from "@/lib/dates";
import { CheckButtons } from "./forms";
import { myToday, type DayEntry, type DayStatus } from "./queries";
import { formatDuration, LEAVE_LABELS, LEAVE_STATUS_STYLES, MANAGE_ROLES, REPORT_ROLES, workedMinutes } from "./rules";

const SECTIONS = [
  { href: "/attendance", label: "My attendance", roles: null },
  { href: "/attendance/team", label: "Team today", roles: MANAGE_ROLES },
  { href: "/attendance/leave", label: "Leave requests", roles: MANAGE_ROLES },
  { href: "/attendance/report", label: "Monthly report", roles: REPORT_ROLES },
  { href: "/attendance/shifts", label: "Shifts and holidays", roles: MANAGE_ROLES },
] as const;

export function AttendanceNav({ role, current, pending = 0 }: { role: Role; current: string; pending?: number }) {
  const sections = SECTIONS.filter((section) => !section.roles || (section.roles as readonly Role[]).includes(role));
  if (sections.length < 2) return null;
  return (
    <nav aria-label="Attendance sections" className="mb-6 flex gap-1 overflow-x-auto border-b border-line">
      {sections.map(({ href, label }) => (
        <Link
          key={href}
          href={href}
          aria-current={href === current ? "page" : undefined}
          className={`-mb-px flex shrink-0 items-center gap-2 border-b-2 px-4 py-2.5 text-sm font-medium ${
            href === current ? "border-brand text-brand-dark" : "border-transparent text-muted hover:text-ink"
          }`}
        >
          {label}
          {href === "/attendance/leave" && pending > 0 && (
            <span className="rounded-full bg-wait-soft px-2 py-0.5 text-xs text-wait">{pending}</span>
          )}
        </Link>
      ))}
    </nav>
  );
}

const DAY_STYLES: Record<DayStatus, [string, string]> = {
  PRESENT: ["Present", "bg-brand-soft text-brand-dark"],
  LATE: ["Late", "bg-wait-soft text-wait"],
  LEAVE: ["On leave", "bg-info-soft text-info"],
  HOLIDAY: ["Holiday", "bg-neutral-soft text-muted"],
  OFF: ["Day off", "bg-neutral-soft text-muted"],
  ABSENT: ["Absent", "bg-danger-soft text-danger"],
  NOT_IN: ["Not in yet", "bg-neutral-soft text-ink"],
  NO_SHIFT: ["No record", "bg-neutral-soft text-muted"],
  FUTURE: ["", ""],
  NOT_TRACKED: ["", ""],
};

export function DayBadge({ entry }: { entry: DayEntry }) {
  const [label, style] = DAY_STYLES[entry.status];
  if (!label) return null;
  const extra = entry.status === "LATE" ? `, ${entry.row!.lateMinutes} min` : entry.status === "LEAVE" && entry.leave ? `, ${LEAVE_LABELS[entry.leave].replace(" leave", "").toLowerCase()}` : "";
  return <span className={`inline-block rounded px-2 py-0.5 text-xs font-medium whitespace-nowrap ${style}`}>{label}{extra}</span>;
}

export function LeaveBadge({ status }: { status: LeaveStatus }) {
  const [label, style] = LEAVE_STATUS_STYLES[status];
  return <span className={`inline-block rounded px-2 py-0.5 text-xs font-medium whitespace-nowrap ${style}`}>{label}</span>;
}

/** "9:02 am to 5:30 pm, 8 h 28 min" for one day. */
export function DayTimes({ entry }: { entry: DayEntry }) {
  if (!entry.row) return <span className="text-muted">{entry.holiday ?? ""}</span>;
  const { checkInAt, checkOutAt } = entry.row;
  return (
    <span className="tabular-nums">
      {formatClock(checkInAt)} to {checkOutAt ? formatClock(checkOutAt) : <span className="text-muted">not checked out</span>}
      {checkOutAt && <span className="text-muted">, {formatDuration(workedMinutes(checkInAt, checkOutAt))}</span>}
    </span>
  );
}

/** The check-in card on the attendance page and the dashboard. */
export async function TodayCard({ userId, compact = false }: { userId: string; compact?: boolean }) {
  const { shift, today } = await myToday(userId);
  const row = today.row;
  const message = row
    ? row.checkOutAt
      ? `You checked in at ${formatClock(row.checkInAt)} and out at ${formatClock(row.checkOutAt)}.`
      : `You checked in at ${formatClock(row.checkInAt)}${row.lateMinutes ? `, ${row.lateMinutes} min late` : ""}.`
    : today.status === "LEAVE" ? "You are on leave today."
    : today.status === "HOLIDAY" ? `Today is a holiday: ${today.holiday}.`
    : today.status === "OFF" ? "Today is your day off."
    : "You have not checked in yet.";
  return (
    <section className={`card flex flex-wrap items-center justify-between gap-4 ${compact ? "mb-6 p-5" : "p-5 sm:p-6"}`}>
      <div className="flex min-w-0 items-center gap-4">
        <span aria-hidden className="flex size-11 shrink-0 items-center justify-center rounded-full bg-brand-soft text-brand"><Clock size={22} /></span>
        <div className="min-w-0">
          <p className="font-medium">{message}</p>
          <p className="text-sm text-muted">
            {shift ? `${shift.name}: ${formatMinutes(shift.startMinute)} to ${formatMinutes(shift.endMinute)}` : "No shift assigned. An admin can assign one."}
            {compact && <> <Link href="/attendance" className="link ml-1">Attendance</Link></>}
          </p>
        </div>
      </div>
      <CheckButtons checkedIn={Boolean(row)} checkedOut={Boolean(row?.checkOutAt)} />
    </section>
  );
}
