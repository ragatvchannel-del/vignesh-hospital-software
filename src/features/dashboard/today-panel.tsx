import type { AppointmentRow } from "@/features/appointments/queries";
import type { AppointmentStatus } from "@/generated/prisma/enums";
import { formatDay, hourNow, today } from "@/lib/dates";

/** In the order patients move through the day. Colours are checked for colour-blind readers on this background. */
const STAGES: { status: AppointmentStatus; label: string; color: string }[] = [
  { status: "DONE", label: "Seen", color: "#2aa583" },
  { status: "IN_CONSULTATION", label: "With doctor", color: "#5b93e6" },
  { status: "WAITING", label: "Waiting", color: "#c8891c" },
  { status: "BOOKED", label: "Still to come", color: "#c5dad4" },
  { status: "NO_SHOW", label: "Did not come", color: "#5d7d75" },
];

type Props = { name: string; rows?: AppointmentRow[]; actions?: React.ReactNode };

/** The greeting, and how far through today's patients the clinic is. */
export function TodayPanel({ name, rows, actions }: Props) {
  const hour = hourNow();
  const greeting = hour < 12 ? "Good morning" : hour < 17 ? "Good afternoon" : "Good evening";
  const open = rows?.filter((row) => row.status !== "CANCELLED") ?? [];
  const stages = STAGES.map((stage) => ({ ...stage, count: open.filter((row) => row.status === stage.status).length }));

  return (
    <section className="mb-6 rounded-lg bg-pine text-white">
      <div className="flex flex-wrap items-start justify-between gap-5 p-6 sm:p-8">
        <div className="min-w-0">
          <p className="text-pine-text">{formatDay(today(), { weekday: "long", day: "numeric", month: "long", year: "numeric" })}</p>
          <h1 className="mt-1 text-2xl font-semibold tracking-tight break-words sm:text-3xl">{greeting}, {name}</h1>
        </div>
        {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
      </div>

      {rows && (
        <div className="px-6 pb-6 sm:px-8 sm:pb-8">
          <p className="mb-4 flex items-baseline gap-3">
            <span className="text-5xl font-semibold tracking-tight">{open.length}</span>
            <span className="text-pine-text">{open.length === 1 ? "appointment" : "appointments"} today</span>
          </p>
          <div aria-hidden className="flex h-3 gap-0.5 overflow-hidden rounded-full bg-pine-light">
            {stages.map(({ status, color, count }) => count > 0 && (
              <div key={status} style={{ flexGrow: count, backgroundColor: color }} />
            ))}
          </div>
          <dl className="mt-5 grid grid-cols-2 gap-x-6 gap-y-4 sm:grid-cols-5">
            {stages.map(({ status, label, color, count }) => (
              <div key={status} className="flex flex-col-reverse justify-end">
                <dt className="flex items-center gap-2 text-sm text-pine-text">
                  <span aria-hidden className="size-2.5 shrink-0 rounded-sm" style={{ backgroundColor: color }} />
                  {label}
                </dt>
                <dd className="text-2xl font-semibold">{count}</dd>
              </div>
            ))}
          </dl>
        </div>
      )}
    </section>
  );
}
