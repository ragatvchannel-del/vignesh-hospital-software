import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { PageHeader } from "@/components/page-header";
import { dbDayLabel } from "@/features/billing/labels";
import { MessageButtons } from "@/features/crm/message-buttons";
import { StopButton } from "@/features/crm/outreach-forms";
import { CrmNav, pillStyle } from "@/features/crm/parts";
import { dueCount, hospitalValues } from "@/features/crm/queries";
import { fillTemplate, STOP_LINE } from "@/features/crm/rules";
import { formatPhone, patientNumber } from "@/features/patients/format";
import { db } from "@/lib/db";
import { requireModule } from "@/lib/session";

export const metadata: Metadata = { title: "Campaign" };

type Props = { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> };

export default async function CampaignPage({ params, searchParams }: Props) {
  const user = await requireModule("crm");
  const campaign = await db.campaign.findUnique({
    where: { id: (await params).id },
    include: {
      madeBy: { select: { name: true } },
      recipients: {
        include: { patient: { select: { id: true, name: true, number: true, phone: true, offersAgreedAt: true, noMessages: true } }, sentBy: { select: { name: true } } },
        orderBy: { patient: { name: "asc" } },
      },
    },
  });
  if (!campaign) notFound();
  const showSent = (await searchParams).show === "sent";
  const [hospital, due] = await Promise.all([hospitalValues(), dueCount()]);
  const wording = `${campaign.body}\n${STOP_LINE}`;
  // Someone who changed their mind after the campaign was made is left out.
  const wants = (row: (typeof campaign.recipients)[number]) => row.patient.offersAgreedAt && !row.patient.noMessages;
  const sent = campaign.recipients.filter((row) => row.sentAt);
  const waiting = campaign.recipients.filter((row) => !row.sentAt && wants(row));
  const stopped = campaign.recipients.length - sent.length - waiting.length;
  const rows = showSent ? sent : waiting;

  return (
    <>
      <PageHeader title={campaign.name}><Link href="/crm/campaigns" className="link">Campaigns</Link> · {campaign.audience} · {dbDayLabel(campaign.createdAt)} by {campaign.madeBy.name}</PageHeader>
      <CrmNav role={user.role} current="/crm/campaigns" due={due} />
      <div className="grid items-start gap-6 lg:grid-cols-[22rem_minmax(0,1fr)]">
        <section className="card p-5">
          <h2 className="mb-3 font-medium">Message</h2>
          <p className="rounded-lg bg-canvas p-3 text-sm break-words whitespace-pre-line">{fillTemplate(wording, hospital)}</p>
          <p className="mt-3 text-sm text-muted">Press WhatsApp beside each name; it opens with the message written. Sending slowly, in small groups, keeps your number from being blocked.</p>
          {stopped > 0 && <p className="mt-3 text-sm text-muted">{stopped} left out because they no longer want these messages.</p>}
        </section>
        <section>
          <div className="mb-3 flex gap-1.5" role="group" aria-label="Show">
            <Link href={`/crm/campaigns/${campaign.id}`} aria-current={!showSent ? "page" : undefined} className={pillStyle(!showSent)}>To send ({waiting.length})</Link>
            <Link href={`/crm/campaigns/${campaign.id}?show=sent`} aria-current={showSent ? "page" : undefined} className={pillStyle(showSent)}>Sent ({sent.length})</Link>
          </div>
          {rows.length === 0 ? <p className="card p-8 text-center text-muted">{showSent ? "Nobody yet." : "Everyone has been sent this message."}</p> : (
            <ul className="card divide-y divide-line">
              {rows.map((row) => (
                <li key={row.patientId} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 px-4 py-3.5 sm:px-5">
                  <div className="min-w-0">
                    <Link href={`/patients/${row.patient.id}`} className="link">{row.patient.name}</Link>
                    <p className="text-sm text-muted">
                      {patientNumber(row.patient.number)}, {formatPhone(row.patient.phone)}
                      {row.sentAt && <> · sent {dbDayLabel(row.sentAt)} by {row.sentBy?.name}</>}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    {!row.sentAt && <MessageButtons compact phone={row.patient.phone} text={fillTemplate(wording, { ...hospital, name: row.patient.name })} log={{ patientId: row.patient.id, campaignId: campaign.id }} />}
                    {wants(row) ? <StopButton patientId={row.patient.id} what="offers" /> : <span className="text-sm text-muted">Messages stopped</span>}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </>
  );
}
