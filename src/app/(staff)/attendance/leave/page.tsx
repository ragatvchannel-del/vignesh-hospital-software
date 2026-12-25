import { CircleCheck } from "lucide-react";
import type { Metadata } from "next";
import { PageHeader } from "@/components/page-header";
import { ROLE_LABELS } from "@/config/roles";
import { dbDayLabel } from "@/features/billing/labels";
import { DecideForm } from "@/features/attendance/forms";
import { AttendanceNav, LeaveBadge } from "@/features/attendance/parts";
import { decidedLeaves, pendingLeaves, type LeaveRow } from "@/features/attendance/queries";
import { daysBetween, formatLeaveDates, LEAVE_LABELS, MANAGE_ROLES } from "@/features/attendance/rules";
import { db } from "@/lib/db";
import { requireModule } from "@/lib/session";

/** Says what was just decided, and warns about patients booked with a doctor on leave. */
async function decisionNotice(id: string) {
  const request = await db.leaveRequest.findUnique({ where: { id }, include: { user: { select: { name: true, role: true } } } });
  if (!request || (request.status !== "APPROVED" && request.status !== "REJECTED")) return null;
  if (request.status === "REJECTED") return `${request.user.name}'s leave was not approved.`;
  const booked = request.user.role === "DOCTOR"
    ? await db.appointment.count({
        where: { doctorId: request.userId, date: { gte: request.fromDate, lte: request.toDate }, status: { in: ["BOOKED", "WAITING"] } },
      })
    : 0;
  return booked
    ? `${request.user.name}'s leave is approved. ${booked} ${booked === 1 ? "patient is" : "patients are"} already booked in those days: call them and move the appointments.`
    : `${request.user.name}'s leave is approved.`;
}

export const metadata: Metadata = { title: "Leave requests" };

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

export default async function LeavePage({ searchParams }: Props) {
  const user = await requireModule("attendance", MANAGE_ROLES);
  const decidedId = (await searchParams).decided;
  const [pending, decided, notice] = await Promise.all([
    pendingLeaves(),
    decidedLeaves(),
    typeof decidedId === "string" ? decisionNotice(decidedId) : null,
  ]);

  return (
    <>
      <PageHeader title="Attendance">Leave requests from staff</PageHeader>
      <AttendanceNav role={user.role} current="/attendance/leave" pending={pending.length} />
      {notice && (
        <p role="status" className="card mb-6 flex items-start gap-3 border-brand bg-brand-soft p-4 font-medium text-brand-dark">
          <CircleCheck size={22} aria-hidden className="mt-0.5 shrink-0" />{notice}
        </p>
      )}

      <h2 className="mb-3 text-base font-semibold">Waiting for a decision ({pending.length})</h2>
      {pending.length === 0 ? (
        <p className="card mb-8 p-8 text-center text-muted">No requests are waiting.</p>
      ) : (
        <ul className="mb-8 grid gap-4 lg:grid-cols-2">
          {pending.map((leave) => (
            <li key={leave.id} className="card space-y-4 p-5">
              <Summary leave={leave} />
              {leave.user.id === user.id
                ? <p className="text-sm text-muted">This is your own request. Another admin has to decide it.</p>
                : <DecideForm id={leave.id} name={leave.user.name} />}
            </li>
          ))}
        </ul>
      )}

      <h2 className="mb-3 text-base font-semibold">Decided and withdrawn</h2>
      {decided.length === 0 ? (
        <p className="card p-8 text-center text-muted">Nothing yet.</p>
      ) : (
        <ul className="card divide-y divide-line">
          {decided.map((leave) => (
            <li key={leave.id} className="px-5 py-3.5">
              <Summary leave={leave} />
              {leave.decidedBy && leave.decidedAt && (
                <p className="mt-1 text-sm text-muted">
                  {leave.decidedBy.name}, {dbDayLabel(leave.decidedAt)}{leave.decisionNote && `: ${leave.decisionNote}`}
                </p>
              )}
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

function Summary({ leave }: { leave: LeaveRow }) {
  const days = daysBetween(leave.fromDate, leave.toDate);
  return (
    <div className="space-y-1">
      <p className="flex flex-wrap items-center justify-between gap-2">
        <span className="font-medium">{leave.user.name} <span className="font-normal text-muted">{ROLE_LABELS[leave.user.role]}</span></span>
        <LeaveBadge status={leave.status} />
      </p>
      <p className="text-sm">{LEAVE_LABELS[leave.type]}, {formatLeaveDates(leave.fromDate, leave.toDate)} ({days} {days === 1 ? "day" : "days"})</p>
      <p className="text-sm break-words text-muted">{leave.reason}</p>
    </div>
  );
}
