import type { AppointmentRow } from "@/features/appointments/queries";
import type { AppointmentStatus } from "@/generated/prisma/enums";
import { formatDay, hourNow, today } from "@/lib/dates";

/** In the order patients move through the day. The colours, light and dark, are in globals.css. */
const STAGES: { status: AppointmentStatus; label: string; color: string }[] = [
  { status: "DONE", label: "Seen", color: "var(--stage-seen)" },
  { status: "IN_CONSULTATION", label: "With doctor", color: "var(--stage-doctor)" },
  { status: "WAITING", label: "Waiting", color: "var(--stage-waiting)" },
  { status: "BOOKED", label: "Still to come", color: "var(--stage-booked)" },
  { status: "NO_SHOW", label: "Did not come", color: "var(--stage-missed)" },
];

type Props = { name: string; rows?: AppointmentRow[]; actions?: React.ReactNode };

/** The greeting, and how far through today's patients the clinic is. */
export function TodayPanel({ name, rows, actions }: Props) {
  const hour = hourNow();
  const greeting = hour < 12 ? "Good morning" : hour < 17 ? "Good afternoon" : "Good evening";
  const open = rows?.filter((row) => row.status !== "CANCELLED") ?? [];
  const stages = STAGES.map((stage) => ({ ...stage, count: open.filter((row) => row.status === stage.status).length }));

  return (
    <>
      <header className="mb-6 flex flex-wrap items-end justify-between gap-4">
        <div className="min-w-0">
          <p className="text-sm text-muted">{formatDay(today(), { weekday: "long", day: "numeric", month: "long", year: "numeric" })}</p>
          <h1 className="mt-1 text-2xl font-semibold tracking-tight break-words sm:text-3xl">{greeting}, {name}</h1>
        </div>
        {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
      </header>

      {rows && (
        <section aria-label="Today's appointments" className="card mb-6 grid gap-x-10 gap-y-5 p-5 sm:p-6 lg:grid-cols-[auto_minmax(0,1fr)] lg:items-center">
          <p className="flex items-baseline gap-3 lg:block lg:border-r lg:border-line lg:pr-10">
            <span className="text-5xl font-semibold tracking-tight">{open.length}</span>
            <span className="text-sm text-muted lg:mt-1 lg:block">{open.length === 1 ? "appointment" : "appointments"} today</span>
          </p>
          <div className="min-w-0">
            <div aria-hidden className="flex h-2 gap-0.5 overflow-hidden rounded-full bg-neutral-soft">
              {stages.map(({ status, color, count }) => count > 0 && (
                <div key={status} style={{ flexGrow: count, backgroundColor: color }} />
              ))}
            </div>
            <dl className="mt-5 grid grid-cols-2 gap-x-6 gap-y-4 sm:grid-cols-5">
              {stages.map(({ status, label, color, count }) => (
                <div key={status} className="flex flex-col-reverse justify-end">
                  <dt className="flex items-center gap-2 text-sm text-muted">
                    <span aria-hidden className="size-2 shrink-0 rounded-full" style={{ backgroundColor: color }} />
                    {label}
                  </dt>
                  <dd className="text-2xl font-semibold tracking-tight">{count}</dd>
                </div>
              ))}
            </dl>
          </div>
        </section>
      )}
    </>
  );
}
