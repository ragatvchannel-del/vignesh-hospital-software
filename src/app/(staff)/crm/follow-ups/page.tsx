import type { Metadata } from "next";
import Link from "next/link";
import { PageHeader } from "@/components/page-header";
import { ClosedFollowUps, CrmNav, FollowUpList } from "@/features/crm/parts";
import { closedToday, dueCount, getTemplates, hospitalValues, openFollowUps, recentlyDone } from "@/features/crm/queries";
import { addDays, today } from "@/lib/dates";
import { requireModule } from "@/lib/session";

export const metadata: Metadata = { title: "Follow-ups" };

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };
const VIEWS = {
  due: { label: "Due now", heading: "Due today and overdue", empty: "Nothing due. Well done." },
  overdue: { label: "Overdue", heading: "Overdue", empty: "Nothing overdue." },
  upcoming: { label: "Next 7 days", heading: "Coming up in the next 7 days", empty: "Nothing planned for the next 7 days." },
  done: { label: "Recently closed", heading: "Recently closed", empty: "Nothing closed yet." },
} as const;
type View = keyof typeof VIEWS;

export default async function FollowUpsPage({ searchParams }: Props) {
  const user = await requireModule("crm");
  const params = await searchParams;
  const view: View = (Object.keys(VIEWS) as View[]).find((key) => key === params.show) ?? "due";
  const mine = params.mine === "yes";
  const now = today();
  const assignedToId = mine ? user.id : undefined;
  const [rows, closed, templates, hospital, due] = await Promise.all([
    view === "due" ? openFollowUps({ until: now, assignedToId })
      : view === "overdue" ? openFollowUps({ until: addDays(now, -1), assignedToId })
        : view === "upcoming" ? openFollowUps({ from: addDays(now, 1), until: addDays(now, 7), assignedToId })
          : Promise.resolve([]),
    view === "done" ? recentlyDone() : view === "due" ? closedToday() : Promise.resolve([]),
    getTemplates(),
    hospitalValues(),
    dueCount(),
  ]);

  const link = (show: View, onlyMine: boolean) => {
    const query = new URLSearchParams();
    if (show !== "due") query.set("show", show);
    if (onlyMine) query.set("mine", "yes");
    const text = query.toString();
    return text ? `/crm/follow-ups?${text}` : "/crm/follow-ups";
  };

  return (
    <>
      <PageHeader title="Follow-ups">Calls and messages to make, with what came of them</PageHeader>
      <CrmNav role={user.role} current="/crm/follow-ups" due={due} />

      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-1.5" role="group" aria-label="Show">
          {(Object.keys(VIEWS) as View[]).map((key) => (
            <Link
              key={key}
              href={link(key, mine)}
              aria-current={key === view ? "page" : undefined}
              className={`rounded-full border px-3 py-1 text-sm ${key === view ? "border-brand bg-brand-soft font-medium text-brand-dark" : "border-line bg-surface text-muted hover:text-ink"}`}
            >
              {VIEWS[key].label}
            </Link>
          ))}
        </div>
        {view !== "done" && (
          <div className="flex gap-1.5 text-sm" role="group" aria-label="Whose">
            <Link href={link(view, false)} aria-current={!mine ? "page" : undefined} className={!mine ? "font-medium text-ink" : "text-muted hover:text-ink"}>Everyone</Link>
            <span className="text-line" aria-hidden>|</span>
            <Link href={link(view, true)} aria-current={mine ? "page" : undefined} className={mine ? "font-medium text-ink" : "text-muted hover:text-ink"}>Mine</Link>
          </div>
        )}
      </div>

      <h2 className="mb-3 text-base font-semibold">{VIEWS[view].heading}{mine && view !== "done" && ", mine"} ({view === "done" ? closed.length : rows.length})</h2>
      {view === "done"
        ? closed.length ? <ClosedFollowUps rows={closed} /> : <p className="card p-8 text-center text-muted">{VIEWS.done.empty}</p>
        : <FollowUpList rows={rows} templates={templates} hospital={hospital} empty={VIEWS[view].empty} />}
      {view === "due" && closed.length > 0 && (
        <section className="mt-8">
          <h2 className="mb-3 text-base font-semibold">Closed today ({closed.length})</h2>
          <ClosedFollowUps rows={closed} />
        </section>
      )}
      <p className="mt-4 text-sm text-muted">
        Follow-ups are planned from an <Link href="/crm/enquiries" className="link">enquiry</Link>, a patient record or an appointment.
      </p>
    </>
  );
}
