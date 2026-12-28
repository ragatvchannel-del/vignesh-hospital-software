import type { Metadata } from "next";
import Link from "next/link";
import { Mark } from "@/components/mark";
import { ThemeToggle } from "@/components/theme-toggle";
import { sessionsOn } from "@/features/appointments/queries";
import { formatMoney } from "@/features/billing/money";
import { getSettings } from "@/features/billing/queries";
import { PublicBookingForm } from "@/features/consultation/booking-controls";
import { onlineDoctors } from "@/features/consultation/queries";
import { BOOK_DAYS_AHEAD } from "@/features/consultation/rules";
import { addDays, formatDay, hasPassed, isDay, today } from "@/lib/dates";
import { PublicFooter } from "@/features/legal/parts";

export const metadata: Metadata = { title: "Book online consultation" };

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

export default async function PublicBookPage({ searchParams }: Props) {
  const settings = await getSettings();
  const params = await searchParams;

  if (!settings.onlineEnabled) {
    return (
      <div className="min-h-dvh bg-canvas px-4 pt-3 pb-12">
        <ThemeToggle className="mb-2 ml-auto" />
        <main className="mx-auto max-w-lg space-y-5">
          <div className="flex items-center gap-3"><Mark /><span className="text-lg font-semibold">{settings.name}</span></div>
          <div className="card space-y-3 p-6">
            <h1 className="text-xl font-semibold">Online booking is closed</h1>
            <p className="text-sm text-muted">
              Online video consultations are not accepting new bookings right now.
              {settings.phone && <> Please call <a href={`tel:${settings.phone}`} className="link">{settings.phone}</a> to book an appointment.</>}
            </p>
            <Link href="/enquire" className="button-quiet">Ask us to call you back</Link>
          </div>
          <PublicFooter className="pt-2" />
        </main>
      </div>
    );
  }

  const doctors = await onlineDoctors();
  const now = today();
  const maxDay = addDays(now, BOOK_DAYS_AHEAD);
  const selectedDoctor = doctors.find((d) => d.id === params.doctor) ?? (doctors.length === 1 ? doctors[0] : undefined);
  const chosenDay = isDay(params.date) && params.date >= now && params.date <= maxDay ? params.date : null;
  // Sessions that have finished today are not offered.
  const openSessions = async (doctorId: string, on: string) => {
    const found = await sessionsOn(doctorId, on);
    const sessions = found.sessions.filter((s) => !hasPassed(on, s.endMinute));
    return { ...found, sessions, over: found.sessions.length > 0 && sessions.length === 0 };
  };
  let day = chosenDay ?? now;
  let availability = selectedDoctor ? await openSessions(selectedDoctor.id, day) : null;
  if (selectedDoctor && !chosenDay && availability?.over) {
    day = addDays(now, 1);
    availability = await openSessions(selectedDoctor.id, day);
  }
  const feeLabel = settings.onlineFeePaise === 0 ? "Free" : formatMoney(settings.onlineFeePaise);

  return (
    <div className="min-h-dvh bg-canvas px-4 pt-3 pb-8 sm:pb-12">
      <ThemeToggle className="mb-2 ml-auto" />
      <main className="mx-auto max-w-2xl space-y-6">
        <header className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <Mark />
            <div>
              <h1 className="text-xl font-semibold">{settings.name}</h1>
              <p className="text-sm text-muted">Book an online video consultation</p>
            </div>
          </div>
          <span className="rounded-full bg-brand-soft px-3 py-1 text-sm font-medium text-brand-dark">Fee: {feeLabel}</span>
        </header>

        <section className="card space-y-6 p-5 sm:p-6">
          {doctors.length === 0 ? (
            <p className="text-sm text-muted">No doctors are available for online consultation right now.</p>
          ) : (
            <>
              <form method="get" action="/book" className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_12rem_auto] sm:items-end">
                <label className="label">
                  Doctor
                  <select name="doctor" className="field" defaultValue={selectedDoctor?.id ?? ""} required>
                    <option value="" disabled>Choose a doctor</option>
                    {doctors.map((d) => (
                      <option key={d.id} value={d.id}>
                        {d.speciality ? `${d.name} (${d.speciality})` : d.name}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="label">
                  Date
                  <input type="date" name="date" min={now} max={maxDay} defaultValue={day} className="field" required />
                </label>
                <button type="submit" className="button-quiet">Check slots</button>
              </form>

              {selectedDoctor && availability && (
                availability.sessions.length > 0 ? (
                  <PublicBookingForm
                    key={`${selectedDoctor.id}:${day}`}
                    doctorId={selectedDoctor.id}
                    date={day}
                    sessions={availability.sessions}
                    feeLabel={feeLabel}
                  />
                ) : (
                  <p className="rounded-lg bg-wait-soft px-4 py-3 text-sm text-wait">
                    {selectedDoctor.name} {availability.onLeave ? "is on leave" : availability.over ? "has finished all sessions" : "has no sessions"} on{" "}
                    {formatDay(day, { weekday: "long", day: "numeric", month: "long" })}. Try another day.
                  </p>
                )
              )}
            </>
          )}
        </section>

        <p className="text-center text-sm text-muted">
          Already booked? <Link href="/book/find" className="link">Find my booking</Link>
          <span aria-hidden> · </span>
          Staff member? <Link href="/login" className="link">Sign in</Link>
        </p>
        <PublicFooter className="pt-2" />
      </main>
    </div>
  );
}
