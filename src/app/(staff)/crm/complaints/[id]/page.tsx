import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { PageHeader } from "@/components/page-header";
import { dbDayLabel } from "@/features/billing/labels";
import { ActivityForm } from "@/features/crm/forms";
import { ComplaintStatusForm } from "@/features/crm/outreach-forms";
import { CrmNav, Timeline } from "@/features/crm/parts";
import { activitiesFor, crmStaff, dueCount } from "@/features/crm/queries";
import { AREA_LABELS, callLink, COMPLAINT_LABELS, COMPLAINT_STYLES, complaintNumber } from "@/features/crm/rules";
import { formatPhone, patientNumber } from "@/features/patients/format";
import { dbToDay, formatDay } from "@/lib/dates";
import { db } from "@/lib/db";
import { requireModule } from "@/lib/session";

export const metadata: Metadata = { title: "Complaint" };

export default async function ComplaintPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireModule("crm");
  const complaint = await db.complaint.findUnique({
    where: { id: (await params).id },
    include: {
      patient: { select: { id: true, name: true, number: true } },
      appointment: { select: { id: true, date: true, doctor: { select: { name: true } } } },
      assignedTo: { select: { id: true, name: true } },
      resolvedBy: { select: { name: true } },
      madeBy: { select: { name: true } },
    },
  });
  if (!complaint) notFound();
  const [activities, staff, due] = await Promise.all([activitiesFor({ complaintId: complaint.id }), crmStaff(), dueCount()]);
  const people = complaint.assignedTo && !staff.some((person) => person.id === complaint.assignedToId) ? [...staff, complaint.assignedTo] : staff;
  const { patient, appointment } = complaint;

  const details: [string, React.ReactNode][] = [
    ["Phone", <a key="phone" href={callLink(complaint.phone)} className="link">{formatPhone(complaint.phone)}</a>],
    ["About", AREA_LABELS[complaint.area]],
    ["What happened", complaint.details],
    ["Patient", patient && <Link key="patient" href={`/patients/${patient.id}`} className="link">{patient.name}, {patientNumber(patient.number)}</Link>],
    ["Visit", appointment && <Link key="visit" href={`/appointments/${appointment.id}`} className="link">{formatDay(dbToDay(appointment.date))}, {appointment.doctor.name}</Link>],
    ["Received", complaint.feedbackId ? `${dbDayLabel(complaint.createdAt)}, from the patient's feedback` : `${dbDayLabel(complaint.createdAt)} by ${complaint.madeBy.name}`],
    ["Solved", complaint.resolvedAt && `${dbDayLabel(complaint.resolvedAt)} by ${complaint.resolvedBy?.name}: ${complaint.resolution}`],
  ];

  return (
    <>
      <PageHeader title={<span className="flex flex-wrap items-center gap-3">{complaint.name}<span className={`badge ${COMPLAINT_STYLES[complaint.status]}`}>{COMPLAINT_LABELS[complaint.status]}</span></span>}>
        <Link href="/crm/complaints" className="link">Complaints</Link> · {complaintNumber(complaint.number)}
      </PageHeader>
      <CrmNav role={user.role} current="/crm/complaints" due={due} />
      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_22rem]">
        <div className="space-y-6">
          <section className="card p-5">
            <dl className="space-y-4">
              {details.filter(([, value]) => value).map(([term, value]) => (
                <div key={term}><dt className="text-sm text-muted">{term}</dt><dd className="break-words whitespace-pre-line">{value}</dd></div>
              ))}
            </dl>
          </section>
          <section>
            <h2 className="mb-3 text-base font-semibold">History</h2>
            <div className="card">
              <div className="border-b border-line p-4 sm:p-5"><ActivityForm complaintId={complaint.id} /></div>
              <Timeline items={activities} />
            </div>
          </section>
        </div>
        <section className="card p-5">
          <h2 className="mb-4 font-medium">Solve it</h2>
          <ComplaintStatusForm complaint={complaint} staff={people} />
        </section>
      </div>
    </>
  );
}
