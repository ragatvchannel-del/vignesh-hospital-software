import { Armchair, CalendarDays, ChartColumn, Stethoscope, UserPlus } from "lucide-react";
import Link from "next/link";
import { StatusBadge } from "@/components/status-badge";
import type { AppointmentRow } from "@/features/appointments/queries";
import { SESSION_LABELS } from "@/features/appointments/status";
import { patientNumber } from "@/features/patients/format";
import { formatClock, formatDay, formatMinutes, formatWait, toDay, today } from "@/lib/dates";
import { Panel } from "./panel";
import { doctorsToday, latestPatients, type DayCount } from "./queries";
import { WeekChart } from "./week-chart";

const QUEUE_SIZE = 6;

export function Queue({ rows, forDoctor }: { rows: AppointmentRow[]; forDoctor: boolean }) {
  // Those with the doctor first, then whoever has waited longest.
  const queue = rows
    .filter((row) => row.status === "IN_CONSULTATION" || row.status === "WAITING")
    .sort((a, b) =>
      Number(b.status === "IN_CONSULTATION") - Number(a.status === "IN_CONSULTATION") ||
      (a.arrivedAt?.getTime() ?? 0) - (b.arrivedAt?.getTime() ?? 0));

  return (
    <Panel
      title="In the clinic now"
      icon={Armchair}
      link={{ href: "/appointments", label: "All appointments" }}
      empty={queue.length === 0 && "Nobody is waiting. Patients appear here when they are marked as arrived."}
    >
      <ul className="divide-y divide-line border-t border-line">
        {queue.slice(0, QUEUE_SIZE).map((row) => (
          <li key={row.id}>
            <Link href={`/appointments/${row.id}`} className="flex items-center gap-4 px-5 py-3 hover:bg-canvas">
              <span className="flex size-10 shrink-0 items-center justify-center rounded-md bg-brand-soft text-lg font-semibold text-brand-dark tabular-nums">
                <span className="sr-only">Token </span>{row.token}
              </span>
              <span className="min-w-0 flex-1">
                <span className="block font-medium break-words">{row.patient.name}</span>
                <span className="block text-sm break-words text-muted">{forDoctor ? row.reason : row.doctor.name}</span>
              </span>
              <span className="flex flex-col items-end gap-1">
                <StatusBadge status={row.status} />
                {row.status === "WAITING" && row.arrivedAt && <span className="text-xs text-muted">for {formatWait(row.arrivedAt)}</span>}
              </span>
            </Link>
          </li>
        ))}
        {queue.length > QUEUE_SIZE && <li className="px-5 py-3 text-sm text-muted">and {queue.length - QUEUE_SIZE} more</li>}
      </ul>
    </Panel>
  );
}

export async function Doctors({ rows, canEdit }: { rows: AppointmentRow[]; canEdit: boolean }) {
  const doctors = await doctorsToday();
  return (
    <Panel
      title="Doctors today"
      icon={Stethoscope}
      link={canEdit ? { href: "/appointments/hours", label: "Doctor hours" } : undefined}
      empty={doctors.length === 0 && "Doctors and their sessions appear here once an admin adds them."}
    >
      <ul className="divide-y divide-line border-t border-line">
        {doctors.map((doctor) => {
          const own = rows.filter((row) => row.doctor.id === doctor.id && row.status !== "CANCELLED" && row.status !== "NO_SHOW");
          const seen = own.filter((row) => row.status === "DONE").length;
          return (
            <li key={doctor.id}>
              <Link href={`/appointments?doctor=${doctor.id}`} className="block px-5 py-3.5 hover:bg-canvas">
                <span className="flex items-baseline justify-between gap-4">
                  <span className="min-w-0 font-medium break-words">{doctor.name}</span>
                  {own.length > 0 && <span className="shrink-0 text-sm">{seen} of {own.length} seen</span>}
                </span>
                <span className="block text-sm text-muted">
                  {doctor.onLeave
                    ? "On leave today"
                    : doctor.hours.length === 0
                      ? "No sessions today"
                      : doctor.hours.map((h) => `${SESSION_LABELS[h.session]} ${formatMinutes(h.startMinute)} to ${formatMinutes(h.endMinute)}`).join(", ")}
                </span>
                {own.length > 0 && (
                  <span aria-hidden className="mt-2.5 block h-1.5 overflow-hidden rounded-full bg-neutral-soft">
                    <span className="block h-full rounded-full bg-brand" style={{ width: `${(seen / own.length) * 100}%` }} />
                  </span>
                )}
              </Link>
            </li>
          );
        })}
      </ul>
    </Panel>
  );
}

export function PastDays({ days }: { days: DayCount[] }) {
  return (
    <Panel
      title="Appointments, last 7 days"
      icon={ChartColumn}
      empty={!days.some((day) => day.booked > 0) && "The chart starts with your first appointment."}
    >
      <div className="mt-auto px-5 pt-5 pb-5"><WeekChart days={days} /></div>
    </Panel>
  );
}

export function NextDays({ days }: { days: DayCount[] }) {
  const upcoming = days.filter((day) => day.booked > 0);
  return (
    <Panel
      title="Coming up, next 7 days"
      icon={CalendarDays}
      empty={upcoming.length === 0 && "No bookings for the next 7 days."}
    >
      <ul className="divide-y divide-line border-t border-line">
        {upcoming.map(({ day, booked }) => (
          <li key={day}>
            <Link href={`/appointments?date=${day}`} className="flex justify-between gap-4 px-5 py-3 hover:bg-canvas">
              <span>{formatDay(day, { weekday: "long", day: "numeric", month: "short" })}</span>
              <span className="font-medium">{booked} booked</span>
            </Link>
          </li>
        ))}
      </ul>
    </Panel>
  );
}

export async function LatestPatients() {
  const patients = await latestPatients();
  return (
    <Panel
      title="Newest patients"
      icon={UserPlus}
      link={{ href: "/patients", label: "All patients" }}
      empty={patients.length === 0 && "Newly registered patients appear here."}
    >
      <ul className="divide-y divide-line border-t border-line">
        {patients.map((patient) => {
          const day = toDay(patient.createdAt);
          return (
            <li key={patient.id}>
              <Link href={`/patients/${patient.id}`} className="flex items-baseline justify-between gap-4 px-5 py-3 hover:bg-canvas">
                <span className="min-w-0">
                  <span className="block font-medium break-words">{patient.name}</span>
                  <span className="block text-sm text-muted tabular-nums">{patientNumber(patient.number)}</span>
                </span>
                <span className="shrink-0 text-sm text-muted">
                  {day === today() ? formatClock(patient.createdAt) : formatDay(day, { day: "numeric", month: "short" })}
                </span>
              </Link>
            </li>
          );
        })}
      </ul>
    </Panel>
  );
}
