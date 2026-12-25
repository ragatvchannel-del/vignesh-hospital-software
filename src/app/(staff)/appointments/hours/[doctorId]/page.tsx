import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { CenteredPage } from "@/components/centered-page";
import { PageHeader } from "@/components/page-header";
import { removeLeave } from "@/features/appointments/actions";
import { HoursForm, LeaveForm } from "@/features/appointments/hours-form";
import { dayToDb, dbToDay, formatDay, minutesToInput, today } from "@/lib/dates";
import { db } from "@/lib/db";
import { requireModule } from "@/lib/session";

export const metadata: Metadata = { title: "Doctor hours" };

export default async function DoctorHoursPage({ params }: { params: Promise<{ doctorId: string }> }) {
  await requireModule("appointments", ["ADMIN"]);
  const now = today();
  const doctor = await db.user.findFirst({
    where: { id: (await params).doctorId, role: "DOCTOR" },
    select: {
      id: true, name: true, speciality: true, hours: true,
      leaves: { where: { date: { gte: dayToDb(now) } }, orderBy: { date: "asc" } },
    },
  });
  if (!doctor) notFound();
  const hours = Object.fromEntries(
    doctor.hours.map((h) => [h.session, {
      weekdays: h.weekdays, start: minutesToInput(h.startMinute), end: minutesToInput(h.endMinute), maxPatients: h.maxPatients,
    }]),
  );

  return (
    <CenteredPage width="split">
      <PageHeader title={doctor.name}>Weekly hours and leave</PageHeader>
      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_20rem]">
        <HoursForm doctorId={doctor.id} speciality={doctor.speciality ?? ""} hours={hours} />
        <section className="card p-5">
          <h2 className="mb-3 text-base font-semibold">Leave</h2>
          <ul className="mb-5 divide-y divide-line">
            {doctor.leaves.length === 0 && <li className="text-sm text-muted">No leave planned.</li>}
            {doctor.leaves.map((leave) => {
              const day = dbToDay(leave.date);
              return (
                <li key={day} className="flex items-center justify-between gap-3 py-2">
                  <span className="min-w-0">
                    <span className="block">{formatDay(day)}</span>
                    {leave.reason && <span className="block text-sm break-words text-muted">{leave.reason}</span>}
                  </span>
                  <form action={removeLeave}>
                    <input type="hidden" name="doctorId" value={doctor.id} />
                    <input type="hidden" name="date" value={day} />
                    <button type="submit" className="py-2 text-sm font-medium text-danger" aria-label={`Remove leave on ${formatDay(day)}`}>Remove</button>
                  </form>
                </li>
              );
            })}
          </ul>
          <LeaveForm doctorId={doctor.id} minDate={now} />
        </section>
      </div>
    </CenteredPage>
  );
}
