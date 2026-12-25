import { PackagePlus } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { PageHeader } from "@/components/page-header";
import { dbDayLabel } from "@/features/billing/labels";
import { formatMoney } from "@/features/billing/money";
import { billNumber } from "@/features/billing/rules";
import { AdjustForm, ItemForm, OpeningStockForm } from "@/features/stock/forms";
import { ExpiryText, LevelBadge } from "@/features/stock/parts";
import { pharmacyPrices } from "@/features/stock/queries";
import { canAdjust, formatExpiry, formatQuantity, MOVE_LABELS, stockLevel } from "@/features/stock/rules";
import { dayToDb, dbToDay, today } from "@/lib/dates";
import { db } from "@/lib/db";
import { requireModule } from "@/lib/session";

export const metadata: Metadata = { title: "Stock item" };

const MOVES_SHOWN = 60;

export default async function ItemPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireModule("stock");
  const id = (await params).id;
  const [item, prices, moves] = await Promise.all([
    db.stockItem.findUnique({
      where: { id },
      include: {
        service: { select: { name: true, pricePaise: true } },
        batches: {
          orderBy: [{ expiry: "asc" }, { createdAt: "asc" }],
          include: { purchase: { select: { id: true, invoiceNumber: true, supplier: { select: { name: true } } } } },
        },
      },
    }),
    pharmacyPrices(),
    db.stockMove.findMany({
      where: { batch: { itemId: id } },
      orderBy: { createdAt: "desc" },
      take: MOVES_SHOWN,
      include: {
        batch: { select: { batchNumber: true } },
        bill: { select: { id: true, financialYear: true, serial: true, customerName: true } },
        user: { select: { name: true } },
      },
    }),
  ]);
  if (!item) notFound();

  const now = dayToDb(today());
  const holding = item.batches.filter((batch) => batch.quantity > 0);
  const usable = holding.filter((batch) => batch.expiry >= now);
  const inStock = usable.reduce((sum, batch) => sum + batch.quantity, 0);
  const expired = holding.reduce((sum, batch) => sum + batch.quantity, 0) - inStock;
  const value = usable.reduce((sum, batch) => sum + batch.quantity * batch.costPaise, 0);
  const usedUp = item.batches.filter((batch) => batch.quantity === 0);
  const adjuster = canAdjust(user.role);

  return (
    <>
      <PageHeader
        title={item.name}
        actions={<Link href="/stock/purchases/new" className="button"><PackagePlus size={18} aria-hidden />Purchase entry</Link>}
      >
        <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <LevelBadge level={stockLevel(inStock, item.reorderLevel)} active={item.active} />
          {item.service ? `Sold as "${item.service.name}" at ${formatMoney(item.service.pricePaise)}` : "Not linked to a pharmacy price, so billing does not change its stock"}
          <Link href="/stock" className="link">Back to stock</Link>
        </span>
      </PageHeader>

      <dl className="mb-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Stat label="In stock" value={formatQuantity(inStock, item.unit)} />
        <Stat label="Reorder at" value={formatQuantity(item.reorderLevel, item.unit)} />
        <Stat label="Expired, not written off" value={formatQuantity(expired, item.unit)} tone={expired > 0 ? "text-danger" : undefined} />
        <Stat label="Value at cost" value={formatMoney(value)} />
      </dl>

      <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_24rem]">
        <div className="min-w-0 space-y-6">
          <section className="card overflow-hidden">
            <h2 className="px-5 pt-5 pb-3 text-base font-semibold">Batches with stock ({holding.length})</h2>
            {holding.length === 0 ? (
              <p className="px-5 pb-6 text-muted">No stock. Add some through purchase entry{adjuster && " or opening stock"}.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead className="border-y border-line bg-canvas text-left text-muted">
                    <tr>
                      <th scope="col" className="px-5 py-2.5 font-medium">Batch</th>
                      <th scope="col" className="px-3 py-2.5 font-medium">Expiry</th>
                      <th scope="col" className="px-3 py-2.5 text-right font-medium">Left</th>
                      <th scope="col" className="px-3 py-2.5 text-right font-medium">Cost each</th>
                      <th scope="col" className="px-5 py-2.5 font-medium">From</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line">
                    {holding.map((batch) => (
                      <tr key={batch.id}>
                        <td className="px-5 py-3 font-medium">{batch.batchNumber}</td>
                        <td className="px-3 py-3 whitespace-nowrap"><ExpiryText expiry={batch.expiry} /></td>
                        <td className="px-3 py-3 text-right whitespace-nowrap tabular-nums">{batch.quantity} of {batch.receivedQty}</td>
                        <td className="px-3 py-3 text-right tabular-nums">{formatMoney(batch.costPaise)}</td>
                        <td className="px-5 py-3">
                          {batch.purchase
                            ? <Link href={`/stock/purchases/${batch.purchase.id}`} className="link">{batch.purchase.supplier.name}, {batch.purchase.invoiceNumber}</Link>
                            : <span className="text-muted">Opening stock</span>}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            {usedUp.length > 0 && (
              <p className="border-t border-line px-5 py-3 text-sm text-muted">
                {usedUp.length} used-up {usedUp.length === 1 ? "batch is" : "batches are"} kept on record: {usedUp.slice(-5).map((batch) => batch.batchNumber).join(", ")}{usedUp.length > 5 && ", …"}.
              </p>
            )}
          </section>

          <section className="card overflow-hidden">
            <h2 className="px-5 pt-5 pb-3 text-base font-semibold">Stock record</h2>
            {moves.length === 0 ? (
              <p className="px-5 pb-6 text-muted">Nothing has come in or gone out yet.</p>
            ) : (
              <ul className="divide-y divide-line border-t border-line">
                {moves.map((move) => (
                  <li key={move.id} className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-4 px-5 py-3 text-sm">
                    <div className="min-w-0">
                      <p className="font-medium">
                        {MOVE_LABELS[move.kind]}
                        {move.bill && <>, <Link href={`/billing/${move.bill.id}`} className="link">bill {billNumber(move.bill)}</Link> to {move.bill.customerName}</>}
                      </p>
                      <p className="break-words text-muted">
                        {dbDayLabel(move.createdAt)}, batch {move.batch.batchNumber}, {move.user.name}{move.reason && `: ${move.reason}`}
                      </p>
                    </div>
                    <p className={`font-medium tabular-nums ${move.quantity < 0 ? "text-danger" : "text-brand-dark"}`}>
                      {move.quantity > 0 ? "+" : ""}{move.quantity}
                    </p>
                  </li>
                ))}
              </ul>
            )}
            {moves.length === MOVES_SHOWN && <p className="border-t border-line px-5 py-3 text-sm text-muted">Showing the latest {MOVES_SHOWN}.</p>}
          </section>
        </div>

        <div className="space-y-6">
          {adjuster && holding.length > 0 && (
            <section className="card p-5">
              <h2 className="mb-1 text-base font-semibold">Correct the stock</h2>
              <p className="mb-4 text-sm text-muted">For expired, damaged or returned units, or after a count.</p>
              <AdjustForm
                unit={item.unit}
                batches={holding.map((batch) => ({
                  id: batch.id,
                  label: `${batch.batchNumber}, exp. ${formatExpiry(dbToDay(batch.expiry))}, ${formatQuantity(batch.quantity, item.unit)} left`,
                }))}
              />
            </section>
          )}
          {adjuster && (
            <section className="card p-5">
              <h2 className="text-base font-semibold">Add opening stock</h2>
              <p className="mt-1 mb-4 text-sm text-muted">Stock already on the shelf before purchases were entered here.</p>
              <OpeningStockForm itemId={item.id} unit={item.unit} />
            </section>
          )}
          <details className="card p-5">
            <summary className="w-fit text-base font-semibold">Change item details</summary>
            <div className="mt-4"><ItemForm item={item} prices={prices} /></div>
          </details>
        </div>
      </div>
    </>
  );
}

function Stat({ label, value, tone }: { label: string; value: string; tone?: string }) {
  return (
    <div className="card p-4">
      <dt className="text-sm text-muted">{label}</dt>
      <dd className={`mt-1 text-xl font-semibold tracking-tight tabular-nums ${tone ?? ""}`}>{value}</dd>
    </div>
  );
}
