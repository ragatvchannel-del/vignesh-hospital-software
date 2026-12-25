import { ChevronLeft, ChevronRight } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { PageHeader } from "@/components/page-header";
import { LeaveForm, WithdrawButton } from "@/features/attendance/forms";
import { AttendanceNav, DayBadge, DayTimes, LeaveBadge, TodayCard } from "@/features/attendance/parts";
import { monthRecords, myLeaves } from "@/features/attendance/queries";
import { daysBetween, formatDuration, formatLeaveDates, formatMonth, isMonth, LEAVE_LABELS, MANAGE_ROLES, monthOf, shiftMonth } from "@/features/attendance/rules";
import { formatDay, today } from "@/lib/dates";
import { db } from "@/lib/db";
import { requireModule } from "@/lib/session";

export const metadata: Metadata = { title: "Attendance" };

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

export default async function AttendancePage({ searchParams }: Props) {
  const user = await requireModule("attendance");
  const params = await searchParams;
  const now = today();
  const month = isMonth(params.month) && params.month <= monthOf(now) ? params.month : monthOf(now);
  const [[me], leaves, pending] = await Promise.all([
    monthRecords(month, user.id),
    myLeaves(user.id),
    MANAGE_ROLES.includes(user.role) ? db.leaveRequest.count({ where: { status: "PENDING" } }) : Promise.resolve(0),
  ]);
  const days = me.entries.filter((entry) => entry.status !== "FUTURE" && entry.status !== "NOT_TRACKED").reverse();

  return (
    <>
      <PageHeader title="Attendance">{formatDay(now, { weekday: "long", day: "numeric", month: "long", year: "numeric" })}</PageHeader>
      <AttendanceNav role={user.role} current="/attendance" pending={pending} />
      <TodayCard userId={user.id} />

      <div className="mt-8 grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_26rem]">
        <section className="card min-w-0 overflow-hidden">
          <header className="flex flex-wrap items-center justify-between gap-3 px-5 pt-5 pb-4">
            <h2 className="text-base font-semibold">{formatMonth(month)}</h2>
            <div className="flex gap-2">
              <Link href={`/attendance?month=${shiftMonth(month, -1)}`} className="button-quiet button-small px-2" aria-label="Previous month"><ChevronLeft size={18} aria-hidden /></Link>
              {month < monthOf(now) && <Link href={`/attendance?month=${shiftMonth(month, 1)}`} className="button-quiet button-small px-2" aria-label="Next month"><ChevronRight size={18} aria-hidden /></Link>}
            </div>
          </header>
          <dl className="grid grid-cols-2 gap-px border-y border-line bg-line sm:grid-cols-5">
            {[
              ["Present", me.totals.present],
              ["Late", me.totals.late],
              ["On leave", me.totals.leave],
              ["Absent", me.totals.absent],
              ["Hours", formatDuration(me.totals.minutes)],
            ].map(([label, value]) => (
              <div key={label} className="bg-surface px-5 py-3 last:max-sm:col-span-2">
                <dt className="text-sm text-muted">{label}</dt>
                <dd className="text-xl font-semibold tabular-nums">{value}</dd>
              </div>
            ))}
          </dl>
          {days.length === 0 ? (
            <p className="px-5 py-8 text-center text-muted">Nothing recorded this month yet.</p>
          ) : (
            <ul className="divide-y divide-line">
              {days.map((entry) => (
                <li key={entry.day} className="grid grid-cols-[7.5rem_minmax(0,1fr)_auto] items-center gap-x-4 px-5 py-2.5 text-sm">
                  <span className={entry.day === now ? "font-medium" : ""}>{formatDay(entry.day, { weekday: "short", day: "numeric", month: "short" })}</span>
                  <span className="min-w-0 break-words">
                    <DayTimes entry={entry} />
                    {entry.row?.editedById && <span className="block text-xs text-muted">Corrected: {entry.row.note}</span>}
                  </span>
                  <DayBadge entry={entry} />
                </li>
              ))}
            </ul>
          )}
        </section>

        <div className="space-y-6">
          <section className="card p-5">
            <h2 className="mb-4 text-base font-semibold">Ask for leave</h2>
            <LeaveForm today={now} />
          </section>
          <section className="card overflow-hidden">
            <h2 className="px-5 pt-5 pb-3 text-base font-semibold">My leave requests</h2>
            {leaves.length === 0 ? (
              <p className="px-5 pb-5 text-sm text-muted">None yet.</p>
            ) : (
              <ul className="divide-y divide-line border-t border-line">
                {leaves.map((leave) => (
                  <li key={leave.id} className="space-y-1 px-5 py-3 text-sm">
                    <p className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-medium">{LEAVE_LABELS[leave.type]}, {daysBetween(leave.fromDate, leave.toDate)} {daysBetween(leave.fromDate, leave.toDate) === 1 ? "day" : "days"}</span>
                      <LeaveBadge status={leave.status} />
                    </p>
                    <p className="text-muted">{formatLeaveDates(leave.fromDate, leave.toDate)}: {leave.reason}</p>
                    {leave.decisionNote && <p className="text-muted">{leave.decidedBy?.name}: {leave.decisionNote}</p>}
                    {leave.status === "PENDING" && <WithdrawButton id={leave.id} />}
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      </div>
    </>
  );
}
