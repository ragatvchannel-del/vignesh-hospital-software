import { MessageCircle } from "lucide-react";
import { whatsappLink } from "@/features/crm/rules";
import { formatDay } from "@/lib/dates";
import { INSTALMENT_LABELS, type InstalmentState, type PlanProgress, reminderText } from "./emi";
import { formatMoney } from "./money";

const STATE_STYLES: Record<InstalmentState, string> = {
  PAID: "bg-brand-soft text-brand-dark",
  PART_PAID: "bg-wait-soft text-wait",
  OVERDUE: "bg-danger-soft text-danger",
  DUE_TODAY: "bg-wait-soft text-wait",
  UPCOMING: "bg-neutral-soft text-muted",
};

export function InstalmentBadge({ state }: { state: InstalmentState }) {
  return <span className={`rounded-full px-2 py-0.5 text-xs font-medium whitespace-nowrap print:border print:border-line ${STATE_STYLES[state]}`}>{INSTALMENT_LABELS[state]}</span>;
}

/** The schedule as printed on the bill: every instalment, its date, and how much of it is paid. */
export function EmiSchedule({ progress, financedPaise, paidBeforePaise }: { progress: PlanProgress; financedPaise: number; paidBeforePaise: number }) {
  return (
    <section className="mt-8 break-inside-avoid" aria-labelledby="emi-heading">
      <h2 id="emi-heading" className="text-base font-semibold">Monthly instalments</h2>
      <p className="mt-1 text-sm text-muted">
        {formatMoney(financedPaise)} in {progress.rows.length} monthly instalments, after {formatMoney(paidBeforePaise)} paid at the start.
        No interest is charged.
      </p>
      <div className="mt-3 overflow-x-auto print:overflow-visible">
        <table className="w-full text-sm tabular-nums">
          <thead>
            <tr className="border-y border-line text-left">
              <th scope="col" className="py-2 pr-2 font-medium sm:pr-3">No.</th>
              <th scope="col" className="px-2 py-2 sm:px-3 font-medium">Due on</th>
              <th scope="col" className="px-2 py-2 sm:px-3 text-right font-medium">Amount</th>
              <th scope="col" className="px-2 py-2 sm:px-3 text-right font-medium">Paid</th>
              <th scope="col" className="py-2 pl-2 text-right sm:pl-3 font-medium">Status</th>
            </tr>
          </thead>
          <tbody>
            {progress.rows.map((row) => (
              <tr key={row.number} className="border-b border-line">
                <td className="py-2 pr-2 sm:pr-3">{row.number}</td>
                <td className="px-2 py-2 sm:px-3 whitespace-nowrap">{formatDay(row.dueOn)}</td>
                <td className="px-2 py-2 sm:px-3 text-right whitespace-nowrap">{formatMoney(row.amountPaise)}</td>
                <td className="px-2 py-2 sm:px-3 text-right whitespace-nowrap">{row.paidPaise ? formatMoney(row.paidPaise) : "–"}</td>
                <td className="py-2 pl-2 text-right sm:pl-3"><InstalmentBadge state={row.state} /></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <dl className="mt-3 ml-auto max-w-72 space-y-1 text-sm tabular-nums">
        <div className="flex justify-between gap-4"><dt className="text-muted">Paid in instalments</dt><dd>{formatMoney(progress.paidPaise)}</dd></div>
        <div className="flex justify-between gap-4 font-medium"><dt>Still to pay</dt><dd>{formatMoney(progress.remainingPaise)}</dd></div>
      </dl>
    </section>
  );
}

export function ReminderLink(props: { phone: string; hospital: string; customer: string; billNumber: string; progress: PlanProgress; count: number }) {
  const { phone, ...rest } = props;
  return (
    <a href={whatsappLink(phone, reminderText(rest))} target="_blank" rel="noreferrer" className="button-quiet w-full">
      <MessageCircle size={18} aria-hidden />Send reminder on WhatsApp
    </a>
  );
}
