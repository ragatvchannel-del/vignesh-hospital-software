import type { Metadata } from "next";
import Link from "next/link";
import { PageHeader } from "@/components/page-header";
import { ROLE_LABELS } from "@/config/roles";
import { DayControls } from "@/features/appointments/day-controls";
import { CorrectForm } from "@/features/attendance/forms";
import { AttendanceNav, DayBadge, DayTimes } from "@/features/attendance/parts";
import { monthRecords } from "@/features/attendance/queries";
import { MANAGE_ROLES, monthOf } from "@/features/attendance/rules";
import { formatDay, isDay, minutesOf, minutesToInput, today } from "@/lib/dates";
import { db } from "@/lib/db";
import { requireModule } from "@/lib/session";

export const metadata: Metadata = { title: "Team attendance" };

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };
const clock = (instant: Date | null | undefined) => (instant ? minutesToInput(minutesOf(instant)) : "");

export default async function TeamPage({ searchParams }: Props) {
  const user = await requireModule("attendance", MANAGE_ROLES);
  const params = await searchParams;
  const now = today();
  const day = isDay(params.date) && params.date <= now ? params.date : now;
  const [people, pending] = await Promise.all([
    monthRecords(monthOf(day), undefined),
    db.leaveRequest.count({ where: { status: "PENDING" } }),
  ]);
  const rows = people
    .filter((person) => person.active)
    .map(({ entries, ...person }) => ({ ...person, entry: entries.find((entry) => entry.day === day)! }));
  const count = (...statuses: string[]) => rows.filter((row) => statuses.includes(row.entry.status)).length;
  const tiles = [
    ["Present", count("PRESENT", "LATE"), "text-brand-dark"],
    ["Late", count("LATE"), "text-wait"],
    ["On leave", count("LEAVE"), "text-info"],
    [day === now ? "Not in yet" : "Absent", count("NOT_IN", "ABSENT"), "text-danger"],
  ] as const;

  return (
    <>
      <PageHeader title="Attendance">{formatDay(day, { weekday: "long", day: "numeric", month: "long", year: "numeric" })}</PageHeader>
      <AttendanceNav role={user.role} current="/attendance/team" pending={pending} />

      <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
        <div className="flex flex-wrap items-end gap-2">
          <DayControls path="/attendance/team" date={day} maxDate={now} doctorId="" doctors={[]} />
          {day !== now && <Link href="/attendance/team" className="button-quiet">Today</Link>}
        </div>
        <p className="text-sm text-muted">{rows.length} active staff</p>
      </div>

      <dl className="mb-6 grid grid-cols-2 gap-4 lg:grid-cols-4">
        {tiles.map(([label, value, tone]) => (
          <div key={label} className="card p-4">
            <dt className="text-sm text-muted">{label}</dt>
            <dd className={`mt-1 text-2xl font-semibold tabular-nums ${value ? tone : ""}`}>{value}</dd>
          </div>
        ))}
      </dl>

      <ul className="card divide-y divide-line">
        {rows.map((row) => (
          <li key={row.id} className="px-5 py-3.5">
            <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-1 md:grid-cols-[minmax(0,1fr)_minmax(0,1.3fr)_8rem]">
              <div className="min-w-0">
                <p className="font-medium break-words">{row.name}</p>
                <p className="text-sm text-muted">{ROLE_LABELS[row.role]}{row.shift ? `, ${row.shift.name}` : ", no shift"}</p>
              </div>
              <p className="text-sm max-md:col-start-1 max-md:row-start-2"><DayTimes entry={row.entry} /></p>
              <p className="text-right max-md:row-start-1 max-md:col-start-2"><DayBadge entry={row.entry} /></p>
            </div>
            <details className="mt-1">
              <summary className="w-fit py-1 text-sm text-brand underline underline-offset-4">Correct {row.name}&apos;s day</summary>
              <div className="max-w-md pt-3 pb-1">
                <CorrectForm key={`${row.id}:${day}`} userId={row.id} date={day} checkIn={clock(row.entry.row?.checkInAt)} checkOut={clock(row.entry.row?.checkOutAt)} />
              </div>
            </details>
          </li>
        ))}
      </ul>
    </>
  );
}
