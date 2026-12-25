import { BellRing, CalendarClock, Inbox, Plus, TrendingUp, TriangleAlert } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { PageHeader } from "@/components/page-header";
import { CrmNav, FollowUpList } from "@/features/crm/parts";
import { crmOverview, getTemplates, hospitalValues, openFollowUps } from "@/features/crm/queries";
import { SOURCE_LABELS, STATUS_LABELS } from "@/features/crm/rules";
import { today } from "@/lib/dates";
import { requireModule } from "@/lib/session";

export const metadata: Metadata = { title: "CRM" };

const BAR_STYLES = { NEW: "bg-info", CONTACTED: "bg-muted", INTERESTED: "bg-wait", CONVERTED: "bg-brand", LOST: "bg-line" } as const;

export default async function CrmPage() {
  const user = await requireModule("crm");
  const [overview, mine, templates, hospital] = await Promise.all([
    crmOverview(),
    openFollowUps({ until: today(), assignedToId: user.id }),
    getTemplates(),
    hospitalValues(),
  ]);
  const { pipeline } = overview;
  const total = Object.values(pipeline).reduce((sum, count) => sum + count, 0);
  const rate = overview.thisMonth ? Math.round((overview.convertedThisMonth / overview.thisMonth) * 100) : 0;
  const biggestSource = Math.max(1, ...overview.sources.map((row) => row.count));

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
        Enquiries, follow-ups and patient reminders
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
        <section>
          <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
            <h2 className="text-base font-semibold">My follow-ups for today</h2>
            <Link href="/crm/follow-ups" className="link text-sm">All follow-ups</Link>
          </div>
          <FollowUpList rows={mine} templates={templates} hospital={hospital} empty="Nothing due for you today." />
        </section>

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
        </div>
      </div>
    </>
  );
}
