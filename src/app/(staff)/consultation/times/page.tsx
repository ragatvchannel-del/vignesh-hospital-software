import type { Metadata } from "next";
import Link from "next/link";
import { CenteredPage } from "@/components/centered-page";
import { PageHeader } from "@/components/page-header";
import { BOOK_DAYS_AHEAD, OPEN_DAYS_AHEAD } from "@/features/consultation/rules";
import { CloseTimeButton, OnlineTimesForm, type CalendarDay } from "@/features/consultation/times-form";
import { addDays, dayToDb, dbToDay, formatDay, formatMinutes, today, weekdayOf } from "@/lib/dates";
import { db } from "@/lib/db";
import { requireModule } from "@/lib/session";

export const metadata: Metadata = { title: "Online times" };

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

export default async function OnlineTimesPage({ searchParams }: Props) {
  const user = await requireModule("consultation", ["ADMIN", "DOCTOR"]);
  const wanted = (await searchParams).doctor;
  const now = today();
  const from = dayToDb(now);
  const doctors = await db.user.findMany({
    where: { role: "DOCTOR", active: true, ...(user.role === "DOCTOR" && { id: user.id }) },
    select: {
      id: true, name: true, onlineConsult: true,
      onlineHours: { where: { date: { gte: from } }, orderBy: [{ date: "asc" }, { startMinute: "asc" }] },
      leaves: { where: { date: { gte: from } }, select: { date: true } },
    },
    orderBy: [{ onlineConsult: "desc" }, { name: "asc" }],
  });
  const doctor = doctors.find((d) => d.id === wanted) ?? doctors[0];
  if (!doctor) {
    return (
      <CenteredPage>
        <PageHeader title="Online times" />
        <p className="card p-8 text-center text-muted">No doctors yet. An admin can add one on the Staff page.</p>
      </CenteredPage>
    );
  }

  const counts = await db.appointment.groupBy({
    by: ["date", "session"],
    where: { doctorId: doctor.id, mode: "ONLINE", date: { gte: from }, status: { not: "CANCELLED" } },
    _count: true,
  });
  const openDays = new Set(doctor.onlineHours.map((h) => dbToDay(h.date)));
  const leaveDays = new Set(doctor.leaves.map((l) => dbToDay(l.date)));
  const days: CalendarDay[] = Array.from({ length: OPEN_DAYS_AHEAD }, (_, i) => {
    const day = addDays(now, i);
    return {
      day, number: String(Number(day.slice(8))), month: formatDay(day, { month: "short" }),
      label: formatDay(day, { weekday: "long", day: "numeric", month: "long" }),
      open: openDays.has(day), onLeave: leaveDays.has(day),
    };
  });

  return (
    <CenteredPage width="split">
      <PageHeader title="Online times">
        Patients can book video calls only on the dates and times opened here. They see the next {BOOK_DAYS_AHEAD} days.
      </PageHeader>
      {doctors.length > 1 && (
        <nav aria-label="Doctor" className="mb-5 flex flex-wrap gap-2">
          {doctors.map((d) => (
            <Link key={d.id} href={`/consultation/times?doctor=${d.id}`} aria-current={d.id === doctor.id ? "page" : undefined}
              className={`${d.id === doctor.id ? "button" : "button-quiet"} button-small`}>{d.name}</Link>
          ))}
        </nav>
      )}
      {!doctor.onlineConsult && (
        <p className="mb-5 rounded-lg bg-wait-soft px-4 py-3 text-sm text-wait">
          {doctor.name} is not turned on for online consultation, so patients cannot see these times.{" "}
          {user.role === "ADMIN" ? <Link href="/consultation/settings" className="font-medium underline">Turn on in Settings</Link> : "Ask an admin to turn it on."}
        </p>
      )}
      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_22rem]">
        <OnlineTimesForm key={doctor.id} doctorId={doctor.id} blanks={weekdayOf(now)} days={days} />
        <section className="card p-5">
          <h2 className="mb-3 text-base font-semibold">Open for {doctor.name}</h2>
          {doctor.onlineHours.length === 0 && <p className="text-sm text-muted">Nothing is open yet, so patients cannot book.</p>}
          <ul className="divide-y divide-line">
            {doctor.onlineHours.map((h) => {
              const day = dbToDay(h.date);
              const time = `${formatMinutes(h.startMinute)} to ${formatMinutes(h.endMinute)}`;
              const booked = counts.find((c) => c.session === h.session && dbToDay(c.date) === day)?._count ?? 0;
              return (
                <li key={`${day}:${h.session}`} className="flex items-center justify-between gap-3 py-2">
                  <span>
                    <span className="block font-medium">{formatDay(day, { weekday: "short", day: "numeric", month: "short" })}</span>
                    <span className="block text-sm">{time}</span>
                    <span className="block text-sm text-muted">{booked} of {h.maxPatients} booked{leaveDays.has(day) && " · on leave, hidden from patients"}</span>
                  </span>
                  <CloseTimeButton doctorId={doctor.id} date={day} session={h.session} label={`${formatDay(day)}, ${time}`} />
                </li>
              );
            })}
          </ul>
        </section>
      </div>
    </CenteredPage>
  );
}
