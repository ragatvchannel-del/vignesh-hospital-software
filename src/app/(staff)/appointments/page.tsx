import { CalendarPlus, ChevronLeft, ChevronRight, Clock } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { AutoRefresh } from "@/components/auto-refresh";
import { PageHeader } from "@/components/page-header";
import { AppointmentList } from "@/features/appointments/appointment-list";
import { DayControls } from "@/features/appointments/day-controls";
import { listAppointments, listDoctors, type AppointmentRow } from "@/features/appointments/queries";
import { SESSION_LABELS, SESSIONS } from "@/features/appointments/status";
import { checkingPaymentCount } from "@/features/consultation/queries";
import { addDays, formatDay, isDay, today } from "@/lib/dates";
import { requireModule } from "@/lib/session";

export const metadata: Metadata = { title: "Appointments" };

type Props = { searchParams: Promise<{ date?: string | string[]; doctor?: string | string[] }> };

export default async function AppointmentsPage({ searchParams }: Props) {
  const user = await requireModule("appointments");
  const params = await searchParams;
  const now = today();
  const day = isDay(params.date) ? params.date : now;
  const isDoctor = user.role === "DOCTOR";
  const [doctors, pendingOnline] = await Promise.all([
    isDoctor ? Promise.resolve([]) : listDoctors(),
    isDoctor ? Promise.resolve(0) : checkingPaymentCount(),
  ]);
  // A doctor only ever sees their own list, whatever the address says.
  const doctorId = isDoctor ? user.id : doctors.find((doctor) => doctor.id === params.doctor)?.id;
  const rows = await listAppointments(day, doctorId);

  const groups = new Map<string, AppointmentRow[]>();
  for (const row of rows) groups.set(row.doctor.id, [...(groups.get(row.doctor.id) ?? []), row]);

  const dayHref = (date: string) =>
    `/appointments?${new URLSearchParams({ date, ...(!isDoctor && doctorId && { doctor: doctorId }) })}`;

  return (
    <>
      {day === now && <AutoRefresh />}
      <PageHeader
        title={isDoctor ? "My appointments" : "Appointments"}
        actions={
          <>
            {!isDoctor && (
              <Link href="/consultation/bookings" className="button-quiet">
                Online bookings{pendingOnline > 0 ? ` (${pendingOnline})` : ""}
              </Link>
            )}
            {user.role === "ADMIN" && <Link href="/appointments/hours" className="button-quiet"><Clock size={16} aria-hidden />Doctor hours</Link>}
            {!isDoctor && <Link href="/appointments/new" className="button"><CalendarPlus size={18} aria-hidden />Book appointment</Link>}
          </>
        }
      >
        {formatDay(day, { weekday: "long", day: "numeric", month: "long", year: "numeric" })}
      </PageHeader>

      <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
        <DayControls
          path="/appointments"
          date={day}
          doctorId={isDoctor ? "" : (doctorId ?? "")}
          doctors={doctors.map((doctor) => ({ id: doctor.id, label: doctor.name }))}
          anyDoctor={isDoctor ? undefined : "All doctors"}
        />
        <nav aria-label="Change day" className="flex gap-2">
          <Link href={dayHref(addDays(day, -1))} className="button-quiet px-2.5" aria-label="Previous day"><ChevronLeft size={18} aria-hidden /></Link>
          <Link href={dayHref(now)} className="button-quiet" aria-current={day === now ? "date" : undefined}>Today</Link>
          <Link href={dayHref(addDays(day, 1))} className="button-quiet px-2.5" aria-label="Next day"><ChevronRight size={18} aria-hidden /></Link>
        </nav>
      </div>

      {rows.length === 0 && <p className="card p-8 text-center text-muted">No appointments on this day.</p>}
      <div className="space-y-8">
        {[...groups.values()].map((group) => (
          <section key={group[0].doctor.id}>
            {!isDoctor && (
              <h2 className="mb-3 text-base font-semibold">
                {group[0].doctor.name}
                {group[0].doctor.speciality && <span className="font-normal text-muted">, {group[0].doctor.speciality}</span>}
              </h2>
            )}
            <div className="space-y-4">
              {SESSIONS.map((session) => {
                const list = group.filter((row) => row.session === session);
                return list.length > 0 && (
                  <div key={session} className="card overflow-hidden">
                    <h3 className="border-b border-line bg-canvas px-5 py-2 text-sm font-medium">{SESSION_LABELS[session]} ({list.length})</h3>
                    <AppointmentList rows={list} day={day} today={now} />
                  </div>
                );
              })}
            </div>
          </section>
        ))}
      </div>
    </>
  );
}
