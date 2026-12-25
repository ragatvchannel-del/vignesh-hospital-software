import { Megaphone } from "lucide-react";
import Link from "next/link";
import { outreachCounts } from "@/features/crm/outreach";
import { appointmentsToRemind, crmOverview, tomorrow } from "@/features/crm/queries";
import { Panel } from "./panel";

export async function CrmPanel() {
  const [overview, nextDay, counts] = await Promise.all([crmOverview(), appointmentsToRemind(tomorrow()), outreachCounts()]);
  const unreminded = nextDay.filter((row) => !row.crmActivities[0] && !row.patient.noMessages).length;
  const rows = [
    { label: "Complaints to solve", count: counts.complaints, href: "/crm/complaints", tone: "text-danger" },
    { label: "Follow-ups overdue", count: overview.overdue, href: "/crm/follow-ups?show=overdue", tone: "text-danger" },
    { label: "Follow-ups due today", count: overview.dueToday, href: "/crm/follow-ups", tone: "text-wait" },
    { label: "New enquiries to call", count: overview.pipeline.NEW, href: "/crm/enquiries?status=NEW", tone: "text-wait" },
    { label: "Tomorrow's patients not reminded", count: unreminded, href: "/crm/reminders", tone: "text-wait" },
    { label: "Missed appointments to call about", count: counts.missed, href: "/crm/recall", tone: "text-wait" },
  ];
  return (
    <Panel title="CRM" icon={Megaphone} link={{ href: "/crm", label: "CRM" }}>
      <p className="px-5 pb-4">
        <span className="block text-3xl font-semibold tracking-tight">{overview.open}</span>
        <span className="text-sm text-muted">Open enquiries, {overview.convertedThisMonth} became patients this month</span>
      </p>
      <dl className="divide-y divide-line border-t border-line">
        {rows.map(({ label, count, href, tone }) => (
          <div key={label} className="flex justify-between gap-4 px-5 py-3">
            <dt>{count > 0 ? <Link href={href} className="link">{label}</Link> : label}</dt>
            <dd className={`font-medium tabular-nums ${count > 0 ? tone : "text-muted"}`}>{count > 0 ? count : "None"}</dd>
          </div>
        ))}
      </dl>
    </Panel>
  );
}
