import { Trash2 } from "lucide-react";
import type { Metadata } from "next";
import { PageHeader } from "@/components/page-header";
import { ROLE_LABELS } from "@/config/roles";
import { WEEKDAYS } from "@/features/appointments/status";
import { removeHoliday } from "@/features/attendance/actions";
import { AssignShiftForm, HolidayForm, ShiftForm } from "@/features/attendance/forms";
import { AttendanceNav } from "@/features/attendance/parts";
import { MANAGE_ROLES } from "@/features/attendance/rules";
import { addDays, dayToDb, dbToDay, formatDay, formatMinutes, today } from "@/lib/dates";
import { db } from "@/lib/db";
import { requireModule } from "@/lib/session";

export const metadata: Metadata = { title: "Shifts and holidays" };

export default async function ShiftsPage() {
  const user = await requireModule("attendance", MANAGE_ROLES);
  const [shifts, staff, holidays, pending] = await Promise.all([
    db.shift.findMany({ orderBy: [{ active: "desc" }, { startMinute: "asc" }], include: { _count: { select: { users: { where: { active: true } } } } } }),
    db.user.findMany({ where: { active: true }, select: { id: true, name: true, role: true, shiftId: true }, orderBy: { name: "asc" } }),
    db.holiday.findMany({ where: { date: { gte: dayToDb(addDays(today(), -30)) } }, orderBy: { date: "asc" } }),
    db.leaveRequest.count({ where: { status: "PENDING" } }),
  ]);
  const usable = shifts.filter((shift) => shift.active).map(({ id, name }) => ({ id, name }));

  return (
    <>
      <PageHeader title="Attendance">Shifts decide who is late and which days count as working days</PageHeader>
      <AttendanceNav role={user.role} current="/attendance/shifts" pending={pending} />

      <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_26rem]">
        <div className="min-w-0 space-y-6">
          <section className="card p-5 sm:p-6">
            <h2 className="mb-4 text-base font-semibold">Add a shift</h2>
            <ShiftForm />
          </section>

          {shifts.length > 0 && (
            <ul className="card divide-y divide-line">
              {shifts.map((shift) => (
                <li key={shift.id}>
                  <details>
                    <summary className="flex items-center justify-between gap-4 px-5 py-3.5 hover:bg-canvas">
                      <span className="min-w-0">
                        <span className={`block font-medium ${shift.active ? "" : "text-muted"}`}>{shift.name}{!shift.active && " (not in use)"}</span>
                        <span className="block text-sm text-muted">
                          {formatMinutes(shift.startMinute)} to {formatMinutes(shift.endMinute)}, {shift.weekdays.map((d) => WEEKDAYS[d]).join(" ")}, late after {shift.graceMinutes} min
                        </span>
                      </span>
                      <span className="flex shrink-0 items-center gap-5 text-sm">
                        <span className="text-muted">{shift._count.users} staff</span>
                        <span className="font-medium text-brand">Edit</span>
                      </span>
                    </summary>
                    <div className="border-t border-line bg-canvas p-5"><ShiftForm shift={shift} /></div>
                  </details>
                </li>
              ))}
            </ul>
          )}

          <section className="card overflow-hidden">
            <h2 className="px-5 pt-5 pb-1 text-base font-semibold">Staff and their shifts</h2>
            <p className="px-5 pb-4 text-sm text-muted">{usable.length === 0 ? "Add a shift first." : "Changes count from the next check-in."}</p>
            <ul className="divide-y divide-line border-t border-line">
              {staff.map((person) => (
                <li key={person.id} className="flex flex-wrap items-center justify-between gap-3 px-5 py-3">
                  <span className="min-w-0">
                    <span className="block font-medium break-words">{person.name}</span>
                    <span className="block text-sm text-muted">{ROLE_LABELS[person.role]}</span>
                  </span>
                  <AssignShiftForm userId={person.id} shiftId={person.shiftId} shifts={usable} />
                </li>
              ))}
            </ul>
          </section>
        </div>

        <section className="card p-5">
          <h2 className="mb-1 text-base font-semibold">Holidays</h2>
          <p className="mb-4 text-sm text-muted">Not counted as absent for anyone on a shift.</p>
          <HolidayForm />
          {holidays.length === 0 ? (
            <p className="mt-4 text-sm text-muted">No holidays added.</p>
          ) : (
            <ul className="mt-4 divide-y divide-line border-t border-line">
              {holidays.map((holiday) => {
                const day = dbToDay(holiday.date);
                return (
                  <li key={day} className="flex items-center justify-between gap-3 py-2.5 text-sm">
                    <span className={day < today() ? "text-muted" : ""}>
                      <span className="font-medium">{holiday.name}</span>, {formatDay(day, { weekday: "short", day: "numeric", month: "short", year: "numeric" })}
                    </span>
                    <form action={removeHoliday}>
                      <input type="hidden" name="date" value={day} />
                      <button type="submit" aria-label={`Remove ${holiday.name}`} className="flex size-9 items-center justify-center rounded-lg text-danger hover:bg-danger-soft"><Trash2 size={16} aria-hidden /></button>
                    </form>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      </div>
    </>
  );
}
