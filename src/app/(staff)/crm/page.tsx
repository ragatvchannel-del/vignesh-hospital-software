import { BellRing, CalendarClock, Inbox, Plus, TrendingUp, TriangleAlert } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { PageHeader } from "@/components/page-header";
import { CrmNav, FollowUpList } from "@/features/crm/parts";
import { CopyLink } from "@/features/consultation/copy-link";
import { outreachCounts } from "@/features/crm/outreach";
import { appointmentsToRemind, crmOverview, getTemplates, hospitalValues, openFollowUps, tomorrow } from "@/features/crm/queries";
import { SOURCE_LABELS, STATUS_LABELS } from "@/features/crm/rules";
import { today } from "@/lib/dates";
import { requireModule } from "@/lib/session";
import { siteUrl } from "@/lib/site";

export const metadata: Metadata = { title: "CRM" };

const BAR_STYLES = { NEW: "bg-info", CONTACTED: "bg-muted", INTERESTED: "bg-wait", CONVERTED: "bg-brand", LOST: "bg-line" } as const;

export default async function CrmPage() {
  const user = await requireModule("crm");
  const [overview, mine, templates, hospital, counts, nextDay, site] = await Promise.all([
    crmOverview(),
    openFollowUps({ until: today(), assignedToId: user.id }),
    getTemplates(),
    hospitalValues(),
    outreachCounts(),
    appointmentsToRemind(tomorrow()),
    siteUrl(),
  ]);
  const { pipeline } = overview;
  const total = Object.values(pipeline).reduce((sum, count) => sum + count, 0);
  const rate = overview.thisMonth ? Math.round((overview.convertedThisMonth / overview.thisMonth) * 100) : 0;
  const biggestSource = Math.max(1, ...overview.sources.map((row) => row.count));

  const todo = [
    { href: "/crm/complaints", label: "Complaints to solve", count: counts.complaints },
    { href: "/crm/enquiries?status=NEW", label: "Website enquiries to answer", count: counts.website },
    { href: "/crm/recall", label: "Missed appointments to call about", count: counts.missed },
    { href: "/crm/reminders", label: "Tomorrow's patients to remind", count: nextDay.filter((row) => !row.crmActivities[0] && !row.patient.noMessages).length },
    { href: "/crm/recall?months=6", label: "Not seen for 6 months, to invite back", count: counts.lapsed },
  ];

  const tiles = [
    { href: "/crm/enquiries", label: "Open enquiries", value: overview.open, icon: Inbox, tone: "text-brand" },
    { href: "/crm/follow-ups?show=overdue", label: "Overdue follow-ups", value: overview.overdue, icon: TriangleAlert, tone: overview.overdue ? "text-danger" : "text-brand" },
    { href: "/crm/follow-ups", label: "Follow-ups due today", value: overview.dueToday, icon: CalendarClock, tone: overview.dueToday ? "text-wait" : "text-brand" },
    { href: "/crm/enquiries?status=all", label: `Became patients this month (${overview.convertedThisMonth} of ${overview.thisMonth})`, value: `${rate}%`, icon: TrendingUp, tone: "text-brand" },
  ];

  return (
    <>
      <PageHeader
        title="CRM"
        actions={
          <>
            <Link href="/crm/reminders" className="button-quiet"><BellRing size={16} aria-hidden />Send reminders</Link>
            <Link href="/crm/enquiries/new" className="button"><Plus size={18} aria-hidden />New enquiry</Link>
          </>
        }
      >
        Enquiries, follow-ups, feedback and patient care after the visit
      </PageHeader>
      <CrmNav role={user.role} current="/crm" due={overview.overdue + overview.dueToday} />

      <div className="mb-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {tiles.map(({ href, label, value, icon: Icon, tone }) => (
          <Link key={label} href={href} className="card flex items-center gap-4 p-4 transition-colors hover:border-control">
            <span className={`flex size-10 shrink-0 items-center justify-center rounded-full bg-canvas ${tone}`}><Icon size={20} aria-hidden /></span>
            <span className="min-w-0">
              <span className="block text-2xl font-semibold tracking-tight tabular-nums">{value}</span>
              <span className="block text-sm text-muted">{label}</span>
            </span>
          </Link>
        ))}
      </div>

      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_22rem]">
        <div className="space-y-6">
          <section>
            <h2 className="mb-3 text-base font-semibold">To do</h2>
            <ul className="card divide-y divide-line">
              {todo.map(({ href, label, count }) => (
                <li key={href}>
                  <Link href={href} className="flex items-center justify-between gap-4 px-4 py-3 hover:bg-canvas sm:px-5">
                    <span>{label}</span>
                    <span className={`font-medium tabular-nums ${count ? "text-wait" : "text-muted"}`}>{count || "None"}</span>
                  </Link>
                </li>
              ))}
            </ul>
          </section>

          <section>
            <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
              <h2 className="text-base font-semibold">My follow-ups for today</h2>
              <Link href="/crm/follow-ups" className="link text-sm">All follow-ups</Link>
            </div>
            <FollowUpList rows={mine} templates={templates} hospital={hospital} empty="Nothing due for you today." />
          </section>
        </div>

        <div className="space-y-6">
          <section className="card p-5">
            <h2 className="mb-4 font-medium">Enquiry pipeline</h2>
            {total === 0 ? (
              <p className="text-sm text-muted">No enquiries yet. <Link href="/crm/enquiries/new" className="link">Add the first one</Link>.</p>
            ) : (
              <>
                <div className="mb-4 flex h-2.5 overflow-hidden rounded-full bg-canvas" aria-hidden>
                  {(Object.keys(pipeline) as (keyof typeof pipeline)[]).map((status) =>
                    pipeline[status] ? <span key={status} className={BAR_STYLES[status]} style={{ width: `${(pipeline[status] / total) * 100}%` }} /> : null,
                  )}
                </div>
                <ul className="space-y-2 text-sm">
                  {(Object.keys(pipeline) as (keyof typeof pipeline)[]).map((status) => (
                    <li key={status}>
                      <Link href={`/crm/enquiries?status=${status}`} className="flex items-center justify-between gap-2 rounded px-1 py-0.5 hover:bg-canvas">
                        <span className="flex items-center gap-2"><span className={`size-2.5 rounded-full ${BAR_STYLES[status]}`} aria-hidden />{STATUS_LABELS[status]}</span>
                        <span className="tabular-nums">{pipeline[status]}</span>
                      </Link>
                    </li>
                  ))}
                </ul>
                <p className="mt-3 border-t border-line pt-3 text-sm text-muted">
                  {overview.open} still open
                </p>
              </>
            )}
          </section>

          <section className="card p-5">
            <h2 className="mb-4 font-medium">Where enquiries came from this month</h2>
            {overview.sources.length === 0 ? (
              <p className="text-sm text-muted">No enquiries this month.</p>
            ) : (
              <ul className="space-y-3 text-sm">
                {overview.sources.map(({ source, count }) => (
                  <li key={source}>
                    <div className="mb-1 flex justify-between gap-2"><span>{SOURCE_LABELS[source]}</span><span className="tabular-nums">{count}</span></div>
                    <div className="h-1.5 rounded-full bg-canvas" aria-hidden><div className="h-full rounded-full bg-brand" style={{ width: `${(count / biggestSource) * 100}%` }} /></div>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className="card p-5">
            <h2 className="font-medium">Patient ratings</h2>
            <p className="mt-1 text-sm text-muted">
              {counts.rating.average === null ? "No ratings in the last 30 days." : <><span className="text-2xl font-semibold tracking-tight text-ink">{counts.rating.average.toFixed(1)}</span> of 5, from {counts.rating.total} in the last 30 days</>}
            </p>
            <Link href="/crm/feedback" className="link mt-2 inline-block text-sm">Feedback</Link>
          </section>

          <section className="card p-5">
            <h2 className="font-medium">Website enquiry form</h2>
            <p className="mt-1 mb-3 text-sm text-muted">Share this link on your website, Google page or Instagram. Answers come in as new enquiries.</p>
            <div className="flex flex-wrap items-center gap-2"><CopyLink url={`${site}/enquire`} compact /><Link href="/enquire" target="_blank" className="button-quiet button-small">Open form</Link></div>
          </section>
        </div>
      </div>
    </>
  );
}
