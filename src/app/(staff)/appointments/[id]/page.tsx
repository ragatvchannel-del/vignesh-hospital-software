import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { PageHeader } from "@/components/page-header";
import { StatusBadge } from "@/components/status-badge";
import { canCancel, nextSteps, SESSION_LABELS } from "@/features/appointments/status";
import { CancelForm, MoveButtons, NotesForm } from "@/features/appointments/status-actions";
import { canOpen } from "@/config/modules";
import { PatientBills } from "@/features/billing/patient-bills";
import { PatientFollowUps } from "@/features/crm/patient-follow-ups";
import { billsFor } from "@/features/billing/queries";
import { formatAge, formatPhone, GENDER_LABELS, patientNumber } from "@/features/patients/format";
import { dbToDay, formatClock, formatDay, today } from "@/lib/dates";
import { db } from "@/lib/db";
import { requireModule } from "@/lib/session";

export const metadata: Metadata = { title: "Appointment" };

export default async function AppointmentPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireModule("appointments");
  const isDoctor = user.role === "DOCTOR";
  const visit = await db.appointment.findFirst({
    where: { id: (await params).id, ...(isDoctor && { doctorId: user.id }) },
    select: {
      id: true, date: true, session: true, token: true, status: true, reason: true, cancelReason: true,
      arrivedAt: true, startedAt: true, finishedAt: true, diagnosis: isDoctor, doctorNotes: isDoctor,
      doctor: { select: { name: true } }, patient: true,
    },
  });
  if (!visit) notFound();

  const bills = isDoctor ? [] : await billsFor(user, { appointmentId: visit.id });
  const day = dbToDay(visit.date);
  const { patient } = visit;
  const steps = nextSteps(visit.status, day, today());
  const details = [
    ["Doctor", visit.doctor.name],
    ["Date", `${formatDay(day)}, ${SESSION_LABELS[visit.session].toLowerCase()}`],
    ["Reason", visit.reason],
    ["Phone", formatPhone(patient.phone)],
    ["Blood group", patient.bloodGroup],
    ["Arrived", visit.arrivedAt && formatClock(visit.arrivedAt)],
    ["Called in", visit.startedAt && formatClock(visit.startedAt)],
    ["Finished", visit.finishedAt && formatClock(visit.finishedAt)],
    ["Cancelled because", visit.cancelReason],
  ].filter((row): row is [string, string] => Boolean(row[1]));

  return (
    <>
      <PageHeader title={`Token ${visit.token}: ${patient.name}`}>
        {patientNumber(patient.number)}, {GENDER_LABELS[patient.gender]}, {formatAge(patient.dateOfBirth)}.{" "}
        <Link href={`/patients/${patient.id}`} className="link">Open patient record</Link>
      </PageHeader>
      {patient.allergies && (
        <p className="mb-5 rounded-md bg-danger-soft px-4 py-3 text-danger"><strong>Allergies:</strong> {patient.allergies}</p>
      )}
      <div className="grid items-start gap-6 lg:grid-cols-[22rem_minmax(0,1fr)]">
        <div className="card space-y-5 p-5">
          <StatusBadge status={visit.status} />
          <dl className="space-y-4">
            {details.map(([term, value]) => (
              <div key={term}>
                <dt className="text-sm text-muted">{term}</dt>
                <dd className="break-words">{value}</dd>
              </div>
            ))}
          </dl>
          {steps.length > 0 && <MoveButtons key={visit.status} id={visit.id} status={visit.status} steps={steps} patientName={patient.name} />}
          {canCancel(visit.status) && <CancelForm id={visit.id} />}
        </div>
        {!isDoctor && (
          <div className="space-y-6">
            <PatientBills bills={bills} newHref={visit.status === "CANCELLED" ? undefined : `/billing/new?appointment=${visit.id}`} />
            {canOpen(user.role, "crm") && (
              <PatientFollowUps patientId={patient.id} userId={user.id} appointmentId={visit.id} defaultPurpose="REVIEW_VISIT" withHistory={false} />
            )}
          </div>
        )}
        {isDoctor && (visit.status === "IN_CONSULTATION" || visit.status === "DONE" ? (
          <NotesForm id={visit.id} diagnosis={visit.diagnosis ?? ""} doctorNotes={visit.doctorNotes ?? ""} />
        ) : (
          <p className="card p-8 text-center text-muted">Call the patient in to write notes.</p>
        ))}
      </div>
    </>
  );
}
