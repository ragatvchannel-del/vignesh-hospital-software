import Link from "next/link";
import { formatMoney } from "@/features/billing/money";
import { dbToDay, today } from "@/lib/dates";
import type { BatchRow } from "./queries";
import { formatExpiry, formatQuantity, type StockLevel } from "./rules";

const SECTIONS = [
  { href: "/stock", label: "Stock" },
  { href: "/stock/purchases", label: "Purchases" },
  { href: "/stock/suppliers", label: "Suppliers" },
] as const;

export function StockNav({ current }: { current: (typeof SECTIONS)[number]["href"] }) {
  return (
    <nav aria-label="Stock sections" className="mb-6 flex gap-1 border-b border-line">
      {SECTIONS.map(({ href, label }) => (
        <Link
          key={href}
          href={href}
          aria-current={href === current ? "page" : undefined}
          className={`-mb-px border-b-2 px-4 py-2.5 text-sm font-medium ${
            href === current ? "border-brand text-brand-dark" : "border-transparent text-muted hover:text-ink"
          }`}
        >
          {label}
        </Link>
      ))}
    </nav>
  );
}

const LEVELS: Record<StockLevel, [string, string]> = {
  OUT: ["Out of stock", "bg-danger-soft text-danger"],
  LOW: ["Low", "bg-wait-soft text-wait"],
  OK: ["In stock", "bg-brand-soft text-brand-dark"],
};

export function LevelBadge({ level, active = true }: { level: StockLevel; active?: boolean }) {
  const [label, style] = active ? LEVELS[level] : ["Not in use", "bg-neutral-soft text-muted"];
  return <span className={`inline-block rounded px-2 py-0.5 text-xs font-medium whitespace-nowrap ${style}`}>{label}</span>;
}

export function ExpiryText({ expiry }: { expiry: Date }) {
  const day = dbToDay(expiry);
  const expired = day < today();
  return <span className={expired ? "font-medium text-danger" : ""}>{formatExpiry(day)}{expired && ", expired"}</span>;
}

/** Batches of many items, for the expiring and expired lists. */
export function BatchList({ batches }: { batches: BatchRow[] }) {
  return (
    <ul className="card divide-y divide-line">
      {batches.map((batch) => (
        <li key={batch.id}>
          <Link
            href={`/stock/items/${batch.item.id}`}
            className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-1 px-5 py-3.5 hover:bg-canvas md:grid-cols-[minmax(0,1fr)_9rem_10rem_8rem]"
          >
            <span className="min-w-0">
              <span className="block font-medium break-words">{batch.item.name}</span>
              <span className="block text-sm text-muted break-words">
                Batch {batch.batchNumber}{batch.purchase ? `, ${batch.purchase.supplier.name}` : ", opening stock"}
              </span>
            </span>
            <span className="text-sm max-md:text-right"><ExpiryText expiry={batch.expiry} /></span>
            <span className="text-sm tabular-nums max-md:col-start-1">{formatQuantity(batch.quantity, batch.item.unit)}</span>
            <span className="text-right text-sm tabular-nums">{formatMoney(batch.quantity * batch.costPaise)}</span>
          </Link>
        </li>
      ))}
    </ul>
  );
}
