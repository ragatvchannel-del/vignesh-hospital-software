import Link from "next/link";
import { dbDayLabel } from "./labels";
import { formatMoney } from "./money";
import type { BillRow } from "./queries";
import { billNumber, DEPARTMENT_LABELS } from "./rules";

export function BillStatus({ bill }: { bill: { cancelledAt: Date | null; totalPaise: number; paidPaise: number } }) {
  const [label, style] = bill.cancelledAt
    ? ["Cancelled", "bg-danger-soft text-danger"]
    : bill.paidPaise >= bill.totalPaise
      ? ["Paid", "bg-brand-soft text-brand-dark"]
      : [`${formatMoney(bill.totalPaise - bill.paidPaise)} due`, "bg-wait-soft text-wait"];
  return <span className={`inline-block rounded px-2 py-0.5 text-xs font-medium whitespace-nowrap ${style}`}>{label}</span>;
}

export function BillList({ bills }: { bills: BillRow[] }) {
  return (
    <ul className="card divide-y divide-line">
      {bills.map((bill) => (
        <li key={bill.id}>
          <Link
            href={`/billing/${bill.id}`}
            className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-1 px-5 py-3.5 hover:bg-canvas md:grid-cols-[8rem_minmax(0,1fr)_8rem_8rem_9rem]"
          >
            <span className="text-sm text-muted tabular-nums max-md:order-3">{billNumber(bill)}</span>
            <span className="min-w-0 max-md:order-1">
              <span className="block font-medium break-words">{bill.customerName}</span>
              <span className="block text-sm text-muted">{dbDayLabel(bill.createdAt)}</span>
            </span>
            <span className="text-sm max-md:order-5">{DEPARTMENT_LABELS[bill.department]}</span>
            <span className={`text-right font-medium tabular-nums max-md:order-2 ${bill.cancelledAt ? "text-muted line-through" : ""}`}>{formatMoney(bill.totalPaise)}</span>
            <span className="text-right max-md:order-4"><BillStatus bill={bill} /></span>
          </Link>
        </li>
      ))}
    </ul>
  );
}
