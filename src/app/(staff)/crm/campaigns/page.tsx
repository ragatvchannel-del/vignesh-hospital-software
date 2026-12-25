import { Plus } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { PageHeader } from "@/components/page-header";
import { CrmNav } from "@/features/crm/parts";
import { dueCount } from "@/features/crm/queries";
import { formatDay, toDay } from "@/lib/dates";
import { db } from "@/lib/db";
import { requireModule } from "@/lib/session";

export const metadata: Metadata = { title: "Campaigns" };

export default async function CampaignsPage() {
  const user = await requireModule("crm");
  const [campaigns, sent, agreed, due] = await Promise.all([
    db.campaign.findMany({ include: { madeBy: { select: { name: true } }, _count: { select: { recipients: true } } }, orderBy: { createdAt: "desc" }, take: 50 }),
    db.campaignRecipient.groupBy({ by: ["campaignId"], where: { sentAt: { not: null } }, _count: true }),
    db.patient.count({ where: { offersAgreedAt: { not: null }, noMessages: false } }),
    dueCount(),
  ]);
  const sentTo = (id: string) => sent.find((row) => row.campaignId === id)?._count ?? 0;

  return (
    <>
      <PageHeader title="Campaigns" actions={user.role === "ADMIN" && <Link href="/crm/campaigns/new" className="button"><Plus size={18} aria-hidden />New campaign</Link>}>
        Health camps and other news, for patients who agreed to hear about them
      </PageHeader>
      <CrmNav role={user.role} current="/crm/campaigns" due={due} />
      <p className="mb-5 text-sm">
        <span className="font-medium">{agreed} {agreed === 1 ? "patient has" : "patients have"} agreed.</span>{" "}
        <span className="text-muted">Ask at the desk, then tick the box under Contact on the patient&apos;s form.</span>
      </p>
      {campaigns.length === 0 ? <p className="card p-8 text-center text-muted">No campaigns yet.{user.role !== "ADMIN" && " An admin can make one."}</p> : (
        <ul className="card divide-y divide-line">
          {campaigns.map((campaign) => (
            <li key={campaign.id}>
              <Link href={`/crm/campaigns/${campaign.id}`} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 px-4 py-3.5 hover:bg-canvas sm:px-5">
                <span className="min-w-0"><span className="block font-medium break-words">{campaign.name}</span><span className="block text-sm text-muted">{campaign.audience} · {formatDay(toDay(campaign.createdAt))} by {campaign.madeBy.name}</span></span>
                <span className="text-sm tabular-nums">Sent to {sentTo(campaign.id)} of {campaign._count.recipients}</span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
