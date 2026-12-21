import { ChevronLeft, ChevronRight, Download } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { PageHeader } from "@/components/page-header";
import { ROLE_LABELS } from "@/config/roles";
import { PrintButton } from "@/features/billing/bill-actions";
import { AttendanceNav } from "@/features/attendance/parts";
import { monthRecords } from "@/features/attendance/queries";
import { formatDuration, formatMonth, isMonth, MANAGE_ROLES, monthOf, REPORT_ROLES, shiftMonth } from "@/features/attendance/rules";
import { today } from "@/lib/dates";
import { db } from "@/lib/db";
import { requireModule } from "@/lib/session";

export const metadata: Metadata = { title: "Attendance report" };

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

export default async function ReportPage({ searchParams }: Props) {
  const user = await requireModule("attendance", REPORT_ROLES);
  const params = await searchParams;
  const current = monthOf(today());
  const month = isMonth(params.month) && params.month <= current ? params.month : current;
  const [people, pending] = await Promise.all([
    monthRecords(month),
    MANAGE_ROLES.includes(user.role) ? db.leaveRequest.count({ where: { status: "PENDING" } }) : Promise.resolve(0),
  ]);

  return (
    <>
      <div className="print:hidden">
        <PageHeader
          title="Attendance"
          actions={
            <>
              <a href={`/attendance/report/download?month=${month}`} className="button-quiet"><Download size={16} aria-hidden />Download for Excel</a>
              <PrintButton />
            </>
          }
        >
          Monthly report for salaries
        </PageHeader>
        <AttendanceNav role={user.role} current="/attendance/report" pending={pending} />
      </div>

      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-xl font-semibold tracking-tight">{formatMonth(month)}</h2>
        <div className="flex gap-2 print:hidden">
          <Link href={`/attendance/report?month=${shiftMonth(month, -1)}`} className="button-quiet px-2.5" aria-label="Previous month"><ChevronLeft size={18} aria-hidden /></Link>
          {month < current && (
            <>
              <Link href={`/attendance/report?month=${shiftMonth(month, 1)}`} className="button-quiet px-2.5" aria-label="Next month"><ChevronRight size={18} aria-hidden /></Link>
              <Link href="/attendance/report" className="button-quiet">This month</Link>
            </>
          )}
        </div>
      </div>

      <div className="card overflow-x-auto print:border-0">
        <table className="w-full text-sm tabular-nums">
          <thead className="border-b border-line bg-canvas text-left text-muted">
            <tr>
              <th scope="col" className="px-5 py-2.5 font-medium">Staff</th>
              <th scope="col" className="px-3 py-2.5 text-right font-medium">Present</th>
              <th scope="col" className="px-3 py-2.5 text-right font-medium">Late</th>
              <th scope="col" className="px-3 py-2.5 text-right font-medium">On leave</th>
              <th scope="col" className="px-3 py-2.5 text-right font-medium">Absent</th>
              <th scope="col" className="px-3 py-2.5 text-right font-medium">Holidays</th>
              <th scope="col" className="px-5 py-2.5 text-right font-medium">Hours worked</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {people.map((person) => (
              <tr key={person.id} className="break-inside-avoid">
                <td className="px-5 py-3">
                  <span className="block font-medium">{person.name}</span>
                  <span className="block text-muted">
                    {ROLE_LABELS[person.role]}, {person.shift?.name ?? "no shift"}{!person.active && ", deactivated"}
                  </span>
                </td>
                <td className="px-3 py-3 text-right font-medium">{person.totals.present}</td>
                <td className={`px-3 py-3 text-right ${person.totals.late ? "text-wait" : "text-muted"}`}>{person.totals.late}</td>
                <td className="px-3 py-3 text-right">{person.totals.leave}</td>
                <td className={`px-3 py-3 text-right ${person.totals.absent ? "font-medium text-danger" : "text-muted"}`}>{person.shift ? person.totals.absent : "–"}</td>
                <td className="px-3 py-3 text-right text-muted">{person.shift ? person.totals.holidays : "–"}</td>
                <td className="px-5 py-3 text-right">
                  {formatDuration(person.totals.minutes)}
                  {person.totals.openDays > 0 && <span className="block text-xs text-wait">{person.totals.openDays} {person.totals.openDays === 1 ? "day" : "days"} without check-out</span>}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="mt-3 text-sm text-muted">
        Absent counts working days of the person&apos;s shift with no check-in and no approved leave. Staff without a shift show only days present.
        Days without a check-out add no hours; an admin can correct them on Team today.
      </p>
    </>
  );
}
