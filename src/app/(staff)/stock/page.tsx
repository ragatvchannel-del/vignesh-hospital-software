import { CalendarClock, PackagePlus, Plus, TriangleAlert, Wallet, Boxes } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { PageHeader } from "@/components/page-header";
import { formatMoney } from "@/features/billing/money";
import { BatchList, ExpiryText, LevelBadge, StockNav } from "@/features/stock/parts";
import { expiredBatches, expiringBatches, stockAlerts, stockItems, type ItemRow } from "@/features/stock/queries";
import { EXPIRY_WARNING_DAYS, formatQuantity } from "@/features/stock/rules";
import { requireModule } from "@/lib/session";

export const metadata: Metadata = { title: "Stock and purchase" };

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };
const VIEWS = ["all", "low", "expiring", "expired"] as const;
type View = (typeof VIEWS)[number];

export default async function StockPage({ searchParams }: Props) {
  await requireModule("stock");
  const params = await searchParams;
  const query = typeof params.find === "string" ? params.find.trim().slice(0, 100) : "";
  const view: View = VIEWS.find((option) => option === params.show) ?? "all";
  const [alerts, items, batches] = await Promise.all([
    stockAlerts(),
    view === "all" || view === "low" ? stockItems(query) : Promise.resolve([]),
    view === "expiring" ? expiringBatches() : view === "expired" ? expiredBatches() : Promise.resolve([]),
  ]);
  const shown = view === "low" ? items.filter((item) => item.active && item.level !== "OK") : items;

  const tiles = [
    { view: "all", label: "Items in use", value: String(alerts.items), icon: Boxes, tone: "text-brand" },
    { view: "low", label: "Low or out of stock", value: String(alerts.low + alerts.out), icon: TriangleAlert, tone: alerts.low + alerts.out ? "text-wait" : "text-brand" },
    { view: "expiring", label: `Expiring in ${EXPIRY_WARNING_DAYS} days`, value: String(alerts.expiring), icon: CalendarClock, tone: alerts.expiring ? "text-wait" : "text-brand" },
    { view: "expired", label: "Expired, to write off", value: String(alerts.expired), icon: TriangleAlert, tone: alerts.expired ? "text-danger" : "text-brand" },
  ] as const;

  return (
    <>
      <PageHeader
        title="Stock and purchase"
        actions={
          <>
            <Link href="/stock/items/new" className="button-quiet"><Plus size={16} aria-hidden />New item</Link>
            <Link href="/stock/purchases/new" className="button"><PackagePlus size={18} aria-hidden />Purchase entry</Link>
          </>
        }
      >
        Medicines and supplies, by batch and expiry
      </PageHeader>
      <StockNav current="/stock" />

      <div className="mb-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-5">
        {tiles.map(({ view: target, label, value, icon: Icon, tone }) => (
          <Link
            key={target}
            href={target === "all" ? "/stock" : `/stock?show=${target}`}
            aria-current={view === target ? "page" : undefined}
            className={`card flex items-center gap-4 p-4 transition-colors hover:border-control ${view === target ? "border-brand ring-1 ring-brand" : ""}`}
          >
            <span className={`flex size-10 shrink-0 items-center justify-center rounded-full bg-canvas ${tone}`}><Icon size={20} aria-hidden /></span>
            <span>
              <span className="block text-2xl font-semibold tracking-tight tabular-nums">{value}</span>
              <span className="block text-sm text-muted">{label}</span>
            </span>
          </Link>
        ))}
        <div className="card flex items-center gap-4 p-4 sm:col-span-2 xl:col-span-1">
          <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-canvas text-brand"><Wallet size={20} aria-hidden /></span>
          <span>
            <span className="block text-2xl font-semibold tracking-tight tabular-nums">{formatMoney(alerts.valuePaise)}</span>
            <span className="block text-sm text-muted">Stock value at cost</span>
          </span>
        </div>
      </div>

      {view === "expiring" || view === "expired" ? (
        <>
          <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
            <h2 className="text-base font-semibold">
              {view === "expiring" ? `Batches expiring in the next ${EXPIRY_WARNING_DAYS} days` : "Expired batches still on the shelf"} ({batches.length})
            </h2>
            <Link href="/stock" className="link text-sm">All items</Link>
          </div>
          {view === "expired" && batches.length > 0 && (
            <p className="mb-3 text-sm text-muted">These are never sold. Open an item to write its expired batch off.</p>
          )}
          {batches.length > 0
            ? <BatchList batches={batches} />
            : <p className="card p-8 text-center text-muted">{view === "expiring" ? "Nothing expires soon." : "No expired stock."}</p>}
        </>
      ) : (
        <>
          <div className="mb-3 flex flex-wrap items-end justify-between gap-4">
            <h2 className="text-base font-semibold">{view === "low" ? "Low or out of stock" : query ? `Items matching "${query}"` : "All items"} ({shown.length})</h2>
            <form className="flex min-w-0 flex-1 basis-72 items-end gap-2 sm:max-w-md">
              {view === "low" && <input type="hidden" name="show" value="low" />}
              <label className="label min-w-0 flex-1">
                <span className="sr-only">Find an item</span>
                <input name="find" type="search" className="field mt-0" placeholder="Find an item" defaultValue={query} />
              </label>
              <button type="submit" className="button-quiet">Find</button>
            </form>
          </div>
          {shown.length > 0 ? (
            <ItemTable items={shown} />
          ) : (
            <div className="card p-8 text-center text-muted">
              {query ? "No item matches." : view === "low" ? "Everything is well stocked." : (
                <>
                  <p>No stock items yet.</p>
                  <Link href="/stock/items/new" className="button mt-4"><Plus size={18} aria-hidden />Add the first item</Link>
                </>
              )}
            </div>
          )}
        </>
      )}
    </>
  );
}

function ItemTable({ items }: { items: ItemRow[] }) {
  return (
    <div className="card overflow-x-auto">
      <table className="w-full text-sm">
        <thead className="border-b border-line bg-canvas text-left text-muted">
          <tr>
            <th scope="col" className="px-5 py-2.5 font-medium">Item</th>
            <th scope="col" className="px-3 py-2.5 text-right font-medium">In stock</th>
            <th scope="col" className="px-3 py-2.5 font-medium max-md:hidden">Next expiry</th>
            <th scope="col" className="px-3 py-2.5 text-right font-medium max-lg:hidden">Value</th>
            <th scope="col" className="px-5 py-2.5 text-right font-medium">Status</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-line">
          {items.map((item) => (
            <tr key={item.id} className="relative hover:bg-canvas">
              <td className="px-5 py-3">
                <Link href={`/stock/items/${item.id}`} className="font-medium break-words after:absolute after:inset-0">{item.name}</Link>
                <span className="block text-muted">
                  {item.priceName ? `Sold at ${formatMoney(item.pricePaise!)} a ${item.unit}` : "Not linked to a price"}
                  {item.expiredQty > 0 && <span className="text-danger">, {formatQuantity(item.expiredQty, item.unit)} expired</span>}
                </span>
              </td>
              <td className="px-3 py-3 text-right whitespace-nowrap tabular-nums">{formatQuantity(item.inStock, item.unit)}</td>
              <td className="px-3 py-3 whitespace-nowrap max-md:hidden">{item.nextExpiry ? <ExpiryText expiry={item.nextExpiry} /> : <span className="text-muted">None</span>}</td>
              <td className="px-3 py-3 text-right tabular-nums max-lg:hidden">{formatMoney(item.valuePaise)}</td>
              <td className="px-5 py-3 text-right"><LevelBadge level={item.level} active={item.active} /></td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
