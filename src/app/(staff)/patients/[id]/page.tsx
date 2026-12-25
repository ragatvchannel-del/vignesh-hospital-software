import { CalendarPlus, Pencil } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { PageHeader } from "@/components/page-header";
import { StatusBadge } from "@/components/status-badge";
import { canOpen } from "@/config/modules";
import { PatientBills } from "@/features/billing/patient-bills";
import { PatientFollowUps } from "@/features/crm/patient-follow-ups";
import { billsFor } from "@/features/billing/queries";
import { LabOrdersCard } from "@/features/lab/parts";
import { ordersFor } from "@/features/lab/queries";
import { ORDER_ROLES } from "@/features/lab/rules";
import { SESSION_LABELS } from "@/features/appointments/status";
import { formatAge, formatPhone, GENDER_LABELS, patientNumber } from "@/features/patients/format";
import { dbToDay, formatDay } from "@/lib/dates";
import { db } from "@/lib/db";
import { requireModule } from "@/lib/session";

export const metadata: Metadata = { title: "Patient" };

export default async function PatientPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireModule("patients");
  const isDoctor = user.role === "DOCTOR";
  const patient = await db.patient.findUnique({ where: { id: (await params).id }, include: { referrer: { select: { name: true } } } });
  if (!patient) notFound();
  const visits = await db.appointment.findMany({
    where: { patientId: patient.id },
    select: {
      id: true, date: true, session: true, token: true, status: true, reason: true, doctorId: true,
      doctor: { select: { name: true } },
      // Medical notes are read from the database only for doctors.
      diagnosis: isDoctor, doctorNotes: isDoctor,
    },
    orderBy: [{ date: "desc" }, { createdAt: "desc" }],
    take: 100,
  });

  const bills = isDoctor ? [] : await billsFor(user, { patientId: patient.id });
  const showLab = canOpen(user.role, "lab");
  const labOrders = showLab ? await ordersFor({ patientId: patient.id }) : [];

  const details = [
    ["Phone", formatPhone(patient.phone)],
    ["Second phone", patient.altPhone && formatPhone(patient.altPhone)],
    ["Date of birth", patient.dobEstimated ? "Not given, age is approximate" : formatDay(dbToDay(patient.dateOfBirth))],
    ["Blood group", patient.bloodGroup],
    ["Address", patient.address],
    ["Front desk notes", patient.notes],
    ["Referred by", patient.referrer?.name],
    ["Messages", patient.noMessages ? "Asked not to be messaged" : patient.offersAgreedAt ? "Agreed to health camp and offer messages" : null],
  ].filter((row): row is [string, string] => Boolean(row[1]));

  return (
    <>
      <PageHeader
        title={patient.name}
        actions={!isDoctor && (
          <>
            <Link href={`/patients/${patient.id}/edit`} className="button-quiet"><Pencil size={16} aria-hidden />Edit</Link>
            <Link href={`/appointments/new?patient=${patient.id}`} className="button"><CalendarPlus size={18} aria-hidden />Book appointment</Link>
          </>
        )}
      >
        {patientNumber(patient.number)}, {GENDER_LABELS[patient.gender]}, {formatAge(patient.dateOfBirth)}
      </PageHeader>

      {patient.allergies && (
        <p className="mb-5 rounded-lg bg-danger-soft px-4 py-3 text-danger"><strong>Disease:</strong> {patient.allergies}</p>
      )}

      <div className="grid items-start gap-6 lg:grid-cols-[22rem_minmax(0,1fr)]">
        <div className="space-y-6">
        <dl className="card space-y-4 p-5">
          {details.map(([term, value]) => (
            <div key={term}>
              <dt className="text-sm text-muted">{term}</dt>
              <dd className="break-words whitespace-pre-line">{value}</dd>
            </div>
          ))}
        </dl>
        {!isDoctor && <PatientBills bills={bills} newHref={`/billing/new?patient=${patient.id}`} />}
        </div>
        <div className="min-w-0 space-y-6">
        {canOpen(user.role, "crm") && <PatientFollowUps patientId={patient.id} userId={user.id} />}
        {showLab && (
          <LabOrdersCard rows={labOrders} newHref={ORDER_ROLES.includes(user.role) ? `/lab/new?patient=${patient.id}` : undefined} />
        )}
        <section>
          <h2 className="mb-3 text-base font-semibold">Visits ({visits.length})</h2>
          {visits.length === 0 ? (
            <p className="card p-8 text-center text-muted">No visits yet.</p>
          ) : (
            <ul className="card divide-y divide-line">
              {visits.map((visit) => (
                <li key={visit.id} className="px-5 py-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    {isDoctor && visit.doctorId !== user.id ? (
                      <span className="font-medium">{formatDay(dbToDay(visit.date))}</span>
                    ) : (
                      <Link href={`/appointments/${visit.id}`} className="link">{formatDay(dbToDay(visit.date))}</Link>
                    )}
                    <StatusBadge status={visit.status} />
                  </div>
                  <p className="text-sm text-muted">{visit.doctor.name}, {SESSION_LABELS[visit.session].toLowerCase()}, token {visit.token}</p>
                  {visit.reason && <p className="mt-1 break-words">{visit.reason}</p>}
                  {visit.diagnosis && <p className="mt-2 break-words"><strong className="font-medium">Diagnosis:</strong> {visit.diagnosis}</p>}
                  {visit.doctorNotes && <p className="mt-1 break-words whitespace-pre-line">{visit.doctorNotes}</p>}
                </li>
              ))}
            </ul>
          )}
        </section>
        </div>
      </div>
    </>
  );
}
