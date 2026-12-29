import { UserPlus } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { CenteredPage } from "@/components/centered-page";
import { PageHeader } from "@/components/page-header";
import { BookingForm } from "@/features/appointments/booking-form";
import { DayControls } from "@/features/appointments/day-controls";
import { listDoctors, onlineSessionsOn, sessionsOn } from "@/features/appointments/queries";
import { videoReady } from "@/features/consultation/daily";
import { formatAge, formatPhone, GENDER_LABELS, patientNumber } from "@/features/patients/format";
import { PatientList } from "@/features/patients/patient-list";
import { findPatients } from "@/features/patients/queries";
import { addDays, formatDay, hasPassed, isDay, today } from "@/lib/dates";
import { db } from "@/lib/db";
import { requireModule } from "@/lib/session";

export const metadata: Metadata = { title: "Book appointment" };

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

export default async function BookPage({ searchParams }: Props) {
  await requireModule("appointments", ["ADMIN", "RECEPTION"]);
  const params = await searchParams;
  const patient = typeof params.patient === "string"
    ? await db.patient.findUnique({ where: { id: params.patient } })
    : null;
  if (!patient) return <ChoosePatient query={typeof params.q === "string" ? params.q.trim().slice(0, 100) : ""} />;

  const now = today();
  const day = isDay(params.date) && params.date >= now ? params.date : now;
  const doctors = await listDoctors();
  const doctor = doctors.find((d) => d.id === params.doctor) ?? (doctors.length === 1 ? doctors[0] : undefined);
  const [availability, online] = doctor
    ? await Promise.all([sessionsOn(doctor.id, day), onlineSessionsOn(doctor.id, day)])
    : [undefined, undefined];
  const onlineSessions = videoReady() ? (online?.sessions ?? []).filter((s) => !hasPassed(day, s.endMinute)) : [];

  return (
    <CenteredPage>
      <PageHeader title="Book appointment">
        For {patient.name}, {patientNumber(patient.number)}, {GENDER_LABELS[patient.gender]}, {formatAge(patient.dateOfBirth)}, {formatPhone(patient.phone)}.{" "}
        <Link href="/appointments/new" className="link">Choose another patient</Link>
      </PageHeader>
      <div className="card space-y-5 p-5 sm:p-6">
        {doctors.length === 0 && <p className="text-muted">No doctors yet. An admin can add one on the Staff page.</p>}
        <DayControls
          path="/appointments/new"
          keep={{ patient: patient.id }}
          date={day}
          minDate={now}
          maxDate={addDays(now, 180)}
          doctorId={doctor?.id ?? ""}
          doctors={doctors.map((d) => ({ id: d.id, label: d.speciality ? `${d.name}, ${d.speciality}` : d.name }))}
          anyDoctor="Choose a doctor"
        />
        {doctor && availability && (availability.sessions.length > 0 || onlineSessions.length > 0 ? (
          <BookingForm
            key={`${doctor.id}:${day}`}
            patientId={patient.id}
            doctorId={doctor.id}
            date={day}
            isToday={day === now}
            sessions={availability.sessions}
            onlineSessions={onlineSessions}
            canOnline={videoReady()}
          />
        ) : (
          <p className="rounded-lg bg-wait-soft px-4 py-3 text-wait">
            {doctor.name} {availability.onLeave ? "is on leave" : "has no hours"} on {formatDay(day, { weekday: "long", day: "numeric", month: "long" })}. Choose another day.
          </p>
        ))}
      </div>
    </CenteredPage>
  );
}

async function ChoosePatient({ query }: { query: string }) {
  const { patients, total } = await findPatients(query);
  return (
    <>
      <PageHeader
        title="Who is the appointment for?"
        actions={<Link href="/patients/new" className="button-quiet"><UserPlus size={16} aria-hidden />Register new patient</Link>}
      />
      <form className="mb-5 flex max-w-xl items-end gap-2">
        <label className="label flex-1">
          Name, phone or VH number
          <input name="q" type="search" className="field" defaultValue={query} autoFocus />
        </label>
        <button type="submit" className="button">Search</button>
      </form>
      {patients.length > 0 ? (
        <>
          <p className="mb-2 text-sm text-muted">
            {query ? `${total} found` : "Latest patients"}{total > patients.length && query ? `, showing the first ${patients.length}` : ""}
          </p>
          <PatientList patients={patients} hrefFor={(id) => `/appointments/new?patient=${id}`} />
        </>
      ) : (
        <p className="card p-8 text-center text-muted">{query ? "No patient matches." : "No patients are registered yet."}</p>
      )}
    </>
  );
}
