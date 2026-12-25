import { FileUser, UserPlus } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { PageHeader } from "@/components/page-header";
import { dbDayLabel } from "@/features/billing/labels";
import { ActivityForm, EnquiryForm, FollowUpForm, LinkPatientForm, StatusForm } from "@/features/crm/forms";
import { MessageButtons } from "@/features/crm/message-buttons";
import { ClosedFollowUps, CrmNav, EnquiryBadge, FollowUpList, Timeline } from "@/features/crm/parts";
import { activitiesFor, crmStaff, dueCount, followUpsFor, getTemplates, hospitalValues, referrerChoices } from "@/features/crm/queries";
import { enquiryNumber, fillTemplate, INTEREST_LABELS, SOURCE_LABELS } from "@/features/crm/rules";
import { formatPhone, patientNumber } from "@/features/patients/format";
import { addDays, today } from "@/lib/dates";
import { db } from "@/lib/db";
import { requireModule } from "@/lib/session";

export const metadata: Metadata = { title: "Enquiry" };

export default async function EnquiryPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireModule("crm");
  const enquiry = await db.enquiry.findUnique({
    where: { id: (await params).id },
    include: {
      doctor: { select: { name: true } },
      assignedTo: { select: { name: true } },
      madeBy: { select: { name: true } },
      patient: { select: { id: true, name: true, number: true } },
      referrer: { select: { id: true, name: true, kind: true } },
    },
  });
  if (!enquiry) notFound();

  const converted = enquiry.status === "CONVERTED";
  const [followUps, activities, staff, doctors, templates, hospital, samePhone, due, choices] = await Promise.all([
    followUpsFor({ enquiryId: enquiry.id }),
    activitiesFor({ enquiryId: enquiry.id }),
    crmStaff(),
    db.user.findMany({ where: { role: "DOCTOR", OR: [{ active: true }, { id: enquiry.doctorId ?? "" }] }, select: { id: true, name: true }, orderBy: { name: "asc" } }),
    getTemplates(),
    hospitalValues(),
    converted ? Promise.resolve([]) : db.patient.findMany({ where: { phone: enquiry.phone }, select: { id: true, name: true, number: true }, take: 10 }),
    dueCount(),
    referrerChoices(),
  ]);
  const referrers = enquiry.referrer && !choices.some((row) => row.id === enquiry.referrerId) ? [...choices, enquiry.referrer] : choices;
  const open = followUps.filter((row) => row.status === "OPEN");
  const closed = followUps.filter((row) => row.status !== "OPEN").reverse();
  const now = today();
  const thanks = fillTemplate(templates.ENQUIRY_THANKS, { ...hospital, name: enquiry.name, interest: INTEREST_LABELS[enquiry.interest].toLowerCase() });

  const details = [
    ["Phone", formatPhone(enquiry.phone)],
    ["Came through", SOURCE_LABELS[enquiry.source]],
    ["Referred by", enquiry.referrer?.name],
    ["Asked about", INTEREST_LABELS[enquiry.interest]],
    ["Doctor wanted", enquiry.doctor?.name],
    ["What they said", enquiry.details],
    ["Looked after by", enquiry.assignedTo?.name ?? "Nobody"],
    ["Added", `${dbDayLabel(enquiry.createdAt)} by ${enquiry.madeBy.name}`],
    ["Reason", enquiry.status === "LOST" ? enquiry.lostReason : null],
  ].filter((row): row is [string, string] => Boolean(row[1]));

  return (
    <>
      <PageHeader
        title={<span className="flex flex-wrap items-center gap-3">{enquiry.name}<EnquiryBadge status={enquiry.status} /></span>}
        actions={
          enquiry.patient ? (
            <Link href={`/patients/${enquiry.patient.id}`} className="button-quiet"><FileUser size={16} aria-hidden />Patient record</Link>
          ) : (
            <Link href={`/patients/new?enquiry=${enquiry.id}`} className="button"><UserPlus size={18} aria-hidden />Register as patient</Link>
          )
        }
      >
        <Link href="/crm/enquiries" className="link">Enquiries</Link> · {enquiryNumber(enquiry.number)}
      </PageHeader>
      <CrmNav role={user.role} current="/crm/enquiries" due={due} />

      {enquiry.patient && (
        <p className="mb-5 rounded-lg bg-brand-soft px-4 py-3 text-brand-dark">
          Registered as <Link href={`/patients/${enquiry.patient.id}`} className="font-medium underline underline-offset-4">{enquiry.patient.name}, {patientNumber(enquiry.patient.number)}</Link>.
        </p>
      )}

      <div className="grid items-start gap-6 lg:grid-cols-[22rem_minmax(0,1fr)]">
        <div className="space-y-6">
          <section className="card p-5">
            <dl className="space-y-4">
              {details.map(([term, value]) => (
                <div key={term}>
                  <dt className="text-sm text-muted">{term}</dt>
                  <dd className="break-words whitespace-pre-line">{value}</dd>
                </div>
              ))}
            </dl>
            <div className="mt-5 border-t border-line pt-4">
              <p className="mb-2 text-sm text-muted">Send the enquiry reply</p>
              <MessageButtons compact phone={enquiry.phone} text={thanks} log={{ enquiryId: enquiry.id }} />
            </div>
          </section>

          {!converted && (
            <section className="card space-y-4 p-5">
              <h2 className="font-medium">Status</h2>
              <StatusForm id={enquiry.id} status={enquiry.status} />
              {samePhone.length > 0 && (
                <div className="border-t border-line pt-4">
                  <LinkPatientForm id={enquiry.id} patients={samePhone.map((p) => ({ id: p.id, label: `${p.name}, ${patientNumber(p.number)}` }))} />
                </div>
              )}
            </section>
          )}

          <details className="card p-5">
            <summary className="font-medium">Edit details</summary>
            <div className="mt-4">
              <EnquiryForm
                enquiry={enquiry}
                referrers={referrers}
                doctors={doctors}
                staff={staff.some((p) => p.id === enquiry.assignedToId) || !enquiry.assignedToId ? staff : [...staff, { id: enquiry.assignedToId, name: enquiry.assignedTo?.name ?? "Former staff" }]}
              />
            </div>
          </details>
        </div>

        <div className="space-y-6">
          <section>
            <h2 className="mb-3 text-base font-semibold">Follow-ups ({open.length} open)</h2>
            <div className="space-y-4">
              {open.length > 0 && <FollowUpList rows={open} templates={templates} hospital={hospital} showPerson={false} empty="" />}
              {enquiry.status !== "LOST" && (
                <details className="card p-5">
                  <summary className="font-medium">Plan a follow-up</summary>
                  <div className="mt-4">
                    <FollowUpForm
                      enquiryId={enquiry.id}
                      patientId={enquiry.patientId ?? undefined}
                      staff={staff.filter((p) => p.id !== user.id)}
                      minDate={now}
                      defaultDate={addDays(now, 1)}
                      defaultPurpose={converted ? "GENERAL" : "ENQUIRY"}
                    />
                  </div>
                </details>
              )}
              <ClosedFollowUps rows={closed} showPerson={false} />
            </div>
          </section>

          <section>
            <h2 className="mb-3 text-base font-semibold">History</h2>
            <div className="card">
              <div className="border-b border-line p-4 sm:p-5"><ActivityForm enquiryId={enquiry.id} /></div>
              <Timeline items={activities} />
            </div>
          </section>
        </div>
      </div>
    </>
  );
}
