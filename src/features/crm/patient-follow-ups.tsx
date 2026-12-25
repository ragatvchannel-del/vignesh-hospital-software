import Link from "next/link";
import type { FollowUpPurpose } from "@/generated/prisma/enums";
import { addDays, today } from "@/lib/dates";
import { db } from "@/lib/db";
import { ActivityForm, FollowUpForm } from "./forms";
import { ClosedFollowUps, FollowUpList, Timeline } from "./parts";
import { COMPLAINT_LABELS, complaintNumber } from "./rules";
import { activitiesFor, crmStaff, followUpsFor, getTemplates, hospitalValues } from "./queries";

type Props = {
  patientId: string;
  userId: string;
  /** Set on an appointment page, so the follow-up records which visit it came from. */
  appointmentId?: string;
  defaultPurpose?: FollowUpPurpose;
  defaultInDays?: number;
  withHistory?: boolean;
};

/** Follow-ups and contact history for one patient. Only for people who can open the CRM. */
export async function PatientFollowUps({ patientId, userId, appointmentId, defaultPurpose = "GENERAL", defaultInDays = 7, withHistory = true }: Props) {
  const [followUps, activities, staff, templates, hospital, complaints] = await Promise.all([
    followUpsFor({ patientId }),
    withHistory ? activitiesFor({ patientId }) : Promise.resolve([]),
    crmStaff(),
    getTemplates(),
    hospitalValues(),
    withHistory ? db.complaint.findMany({ where: { patientId }, select: { id: true, number: true, status: true }, orderBy: { createdAt: "desc" }, take: 5 }) : Promise.resolve([]),
  ]);
  const open = followUps.filter((row) => row.status === "OPEN");
  const closed = followUps.filter((row) => row.status !== "OPEN").reverse().slice(0, 5);
  const now = today();

  return (
    <section>
      <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-base font-semibold">Follow-ups ({open.length} open)</h2>
        <Link href="/crm/follow-ups" className="link text-sm">All follow-ups</Link>
      </div>
      <div className="space-y-4">
        {open.length > 0 && <FollowUpList rows={open} templates={templates} hospital={hospital} showPerson={false} empty="" />}
        <details className="card p-5">
          <summary className="font-medium">Plan a follow-up</summary>
          <div className="mt-4">
            <FollowUpForm
              patientId={patientId}
              appointmentId={appointmentId}
              staff={staff.filter((person) => person.id !== userId)}
              minDate={now}
              defaultDate={addDays(now, defaultInDays)}
              defaultPurpose={defaultPurpose}
            />
          </div>
        </details>
        <ClosedFollowUps rows={closed} showPerson={false} />
        {withHistory && (
          <p className="flex flex-wrap gap-x-4 gap-y-1 text-sm">
            {complaints.map((row) => (
              <Link key={row.id} href={`/crm/complaints/${row.id}`} className="link">Complaint {complaintNumber(row.number)} ({COMPLAINT_LABELS[row.status].toLowerCase()})</Link>
            ))}
            <Link href={`/crm/complaints/new?patient=${patientId}`} className="link">Write down a complaint</Link>
          </p>
        )}
        {withHistory && (
          <details className="card">
            <summary className="px-5 py-4 font-medium">Contact history ({activities.length})</summary>
            <div className="border-y border-line p-4 sm:p-5"><ActivityForm patientId={patientId} /></div>
            <Timeline items={activities} />
          </details>
        )}
      </div>
    </section>
  );
}
