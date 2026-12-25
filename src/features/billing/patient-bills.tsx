import { Plus } from "lucide-react";
import Link from "next/link";
import { BillStatus } from "./bill-list";
import { dbDayLabel } from "./labels";
import { formatMoney } from "./money";
import type { BillRow } from "./queries";
import { DEPARTMENT_LABELS } from "./rules";

export function PatientBills({ bills, newHref }: { bills: BillRow[]; newHref?: string }) {
  return (
    <section className="card">
      <header className="flex items-center justify-between gap-3 px-5 py-4">
        <h2 className="text-base font-semibold">Bills</h2>
        {newHref && <Link href={newHref} className="button-quiet button-small"><Plus size={16} aria-hidden />Make bill</Link>}
      </header>
      {bills.length === 0 ? (
        <p className="px-5 pb-5 text-sm text-muted">No bills yet.</p>
      ) : (
        <ul className="divide-y divide-line border-t border-line">
          {bills.map((bill) => (
            <li key={bill.id}>
              <Link href={`/billing/${bill.id}`} className="flex items-center justify-between gap-4 px-5 py-3 hover:bg-canvas">
                <span className="min-w-0">
                  <span className="block font-medium">{DEPARTMENT_LABELS[bill.department]}, {formatMoney(bill.totalPaise)}</span>
                  <span className="block text-sm text-muted">{dbDayLabel(bill.createdAt)}</span>
                </span>
                <BillStatus bill={bill} />
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
