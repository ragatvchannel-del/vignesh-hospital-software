import type { Metadata } from "next";
import Link from "next/link";
import { after } from "next/server";
import { runAutopay } from "@/features/billing/autopay";
import { mandateLabel } from "@/features/billing/autopay-rules";
import { PageHeader } from "@/components/page-header";
import { InstalmentBadge } from "@/features/billing/emi-parts";
import { emiTotals, type EmiRow, listEmiPlans } from "@/features/billing/emi-queries";
import { formatMoney } from "@/features/billing/money";
import { billNumber } from "@/features/billing/rules";
import { formatPhone } from "@/features/patients/format";
import { addDays, formatDay, today } from "@/lib/dates";
import { requireModule } from "@/lib/session";

export const metadata: Metadata = { title: "Instalments" };

const VIEWS = {
  overdue: "Overdue",
  week: "Due in the next 7 days",
  active: "All running plans",
  done: "Fully paid",
  stopped: "Stopped",
} as const;
type View = keyof typeof VIEWS;

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

export default async function InstalmentsPage({ searchParams }: Props) {
  const user = await requireModule("billing");
  after(() => runAutopay());
  const show = String((await searchParams).show);
  const view: View = show in VIEWS ? (show as View) : "active";
  const day = today();
  const rows = await listEmiPlans(user.role, day, view === "stopped");
  const totals = emiTotals(view === "stopped" ? [] : rows, day);
  const weekEnd = addDays(day, 7);
  const shown = rows.filter(({ progress }) => {
    if (view === "stopped") return true;
    if (view === "done") return progress.complete;
    if (progress.complete) return false;
    if (view === "overdue") return progress.overduePaise > 0;
    if (view === "week") return progress.next !== null && progress.next.dueOn <= weekEnd;
    return true;
  });
  // The ones to chase first come first.
  if (view !== "stopped" && view !== "done") {
    shown.sort((a, b) => (a.progress.next?.dueOn ?? "9").localeCompare(b.progress.next?.dueOn ?? "9"));
  }

  return (
    <>
      <PageHeader title="Instalments">
        Monthly payment plans on bills. No interest is charged. <Link href="/billing" className="link">Back to billing</Link>
      </PageHeader>

      {view !== "stopped" && (
        <dl className="card mb-6 grid grid-cols-1 gap-px overflow-hidden bg-line sm:grid-cols-3">
          <Tile label={`Still to collect, ${totals.activeCount} ${totals.activeCount === 1 ? "plan" : "plans"}`} value={formatMoney(totals.outstandingPaise)} />
          <Tile label={`Overdue, ${totals.overdueCount} ${totals.overdueCount === 1 ? "plan" : "plans"}`} value={formatMoney(totals.overduePaise)} danger={totals.overduePaise > 0} />
          <Tile label={`Due in the next 7 days, ${totals.dueSoonCount} ${totals.dueSoonCount === 1 ? "instalment" : "instalments"}`} value={formatMoney(totals.dueSoonPaise)} />
        </dl>
      )}

      <nav aria-label="Show" className="mb-4 flex flex-wrap gap-2">
        {(Object.keys(VIEWS) as View[]).map((key) => (
          <Link key={key} href={`/billing/emi?show=${key}`} aria-current={key === view ? "page" : undefined}
            className={key === view ? "button" : "button-quiet"}>
            {VIEWS[key]}
          </Link>
        ))}
      </nav>

      <h2 className="mb-3 text-base font-semibold">{VIEWS[view]} ({shown.length})</h2>
      {shown.length === 0 ? (
        <p className="card p-8 text-center text-muted">
          {view === "overdue" ? "Nothing is overdue." : "No plans here. Start one from a bill that has money due."}
        </p>
      ) : (
        <ul className="card divide-y divide-line">
          {shown.map((row) => <PlanRow key={row.plan.id} row={row} stopped={view === "stopped"} />)}
        </ul>
      )}
    </>
  );
}

function Tile({ label, value, danger = false }: { label: string; value: string; danger?: boolean }) {
  return (
    <div className="flex flex-col-reverse justify-end bg-surface px-5 py-4">
      <dt className="text-sm text-muted">{label}</dt>
      <dd className={`text-2xl font-semibold tracking-tight ${danger ? "text-danger" : ""}`}>{value}</dd>
    </div>
  );
}

function PlanRow({ row: { plan, progress }, stopped }: { row: EmiRow; stopped: boolean }) {
  const next = progress.next;
  return (
    <li>
      <Link
        href={`/billing/${plan.bill.id}`}
        className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-1 px-4 py-3.5 hover:bg-canvas sm:px-5 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)_minmax(0,1.2fr)_8rem]"
      >
        <span className="min-w-0">
          <span className="block font-medium break-words">{plan.bill.customerName}</span>
          <span className="block text-sm text-muted">
            Bill {billNumber(plan.bill)}{plan.phone && ` · ${formatPhone(plan.phone)}`}
          </span>
          {plan.mandates[0] && !stopped && (
            <span className={`block text-xs ${plan.mandates[0].status === "ACTIVE" ? "text-brand-dark" : "text-wait"}`}>
              UPI AutoPay: {mandateLabel(plan.mandates[0].status).toLowerCase()}
            </span>
          )}
        </span>
        <span className="text-right text-sm tabular-nums lg:order-last">
          {formatMoney(progress.remainingPaise)}
          <span className="block text-muted">to pay</span>
        </span>
        <span className="text-sm max-lg:col-span-2">
          {progress.paidCount} of {progress.rows.length} paid
          <span className="block text-muted">{formatMoney(plan.financedPaise)} plan</span>
        </span>
        <span className="text-sm max-lg:col-span-2">
          {stopped ? (
            <span className="break-words text-muted">Stopped: {plan.cancelReason}</span>
          ) : progress.complete ? (
            <InstalmentBadge state="PAID" />
          ) : progress.overduePaise > 0 ? (
            <><InstalmentBadge state="OVERDUE" /> <span className="tabular-nums">{formatMoney(progress.overduePaise)}</span></>
          ) : next && (
            <>Next {formatMoney(next.owingPaise)} <span className="block text-muted">on {formatDay(next.dueOn)}</span></>
          )}
        </span>
      </Link>
    </li>
  );
}
