import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { PageHeader } from "@/components/page-header";
import { PrintButton } from "@/features/billing/bill-actions";
import { dbDayLabel } from "@/features/billing/labels";
import { formatMoney } from "@/features/billing/money";
import { ExpiryText } from "@/features/stock/parts";
import { formatQuantity } from "@/features/stock/rules";
import { dbToDay, formatDay } from "@/lib/dates";
import { db } from "@/lib/db";
import { requireModule } from "@/lib/session";

export const metadata: Metadata = { title: "Purchase" };

export default async function PurchasePage({ params }: { params: Promise<{ id: string }> }) {
  await requireModule("stock");
  const purchase = await db.purchase.findUnique({
    where: { id: (await params).id },
    include: {
      supplier: true,
      madeBy: { select: { name: true } },
      batches: { orderBy: { position: "asc" }, include: { item: { select: { id: true, name: true, unit: true } } } },
    },
  });
  if (!purchase) notFound();

  return (
    <>
      <div className="print:hidden">
        <PageHeader
          title={`Invoice ${purchase.invoiceNumber}`}
          actions={<><Link href="/stock/purchases/new" className="button-quiet">New purchase</Link><PrintButton /></>}
        >
          <Link href="/stock/purchases" className="link">Back to purchases</Link>
        </PageHeader>
      </div>

      <article className="card p-5 sm:p-8 print:border-0 print:p-0">
        <header className="flex flex-wrap justify-between gap-5 border-b-2 border-brand pb-5">
          <div className="min-w-0">
            <p className="text-sm text-muted">Supplier</p>
            <p className="text-xl font-semibold tracking-tight break-words">{purchase.supplier.name}</p>
            {purchase.supplier.address && <p className="text-sm">{purchase.supplier.address}</p>}
            <p className="text-sm">{[purchase.supplier.phone, purchase.supplier.gstin && `GSTIN ${purchase.supplier.gstin}`].filter(Boolean).join(", ")}</p>
          </div>
          <div className="sm:text-right">
            <p className="text-base font-semibold">Purchase</p>
            <p className="text-sm">Invoice {purchase.invoiceNumber}, dated {formatDay(dbToDay(purchase.invoiceDate))}</p>
            <p className="text-sm text-muted">Entered {dbDayLabel(purchase.createdAt)} by {purchase.madeBy.name}</p>
          </div>
        </header>

        <div className="mt-5 overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-y border-line text-left">
                <th scope="col" className="py-2 pr-3 font-medium">Item</th>
                <th scope="col" className="px-3 py-2 font-medium">Batch</th>
                <th scope="col" className="px-3 py-2 font-medium">Expiry</th>
                <th scope="col" className="px-3 py-2 text-right font-medium">Quantity</th>
                <th scope="col" className="px-3 py-2 text-right font-medium">Cost each</th>
                <th scope="col" className="py-2 pl-3 text-right font-medium">Amount</th>
              </tr>
            </thead>
            <tbody>
              {purchase.batches.map((batch) => (
                <tr key={batch.id} className="border-b border-line align-top tabular-nums">
                  <td className="py-2.5 pr-3 break-words"><Link href={`/stock/items/${batch.item.id}`} className="link print:no-underline">{batch.item.name}</Link></td>
                  <td className="px-3 py-2.5">{batch.batchNumber}</td>
                  <td className="px-3 py-2.5 whitespace-nowrap"><ExpiryText expiry={batch.expiry} /></td>
                  <td className="px-3 py-2.5 text-right whitespace-nowrap">{formatQuantity(batch.receivedQty, batch.item.unit)}</td>
                  <td className="px-3 py-2.5 text-right whitespace-nowrap">{formatMoney(batch.costPaise)}</td>
                  <td className="py-2.5 pl-3 text-right whitespace-nowrap">{formatMoney(batch.receivedQty * batch.costPaise)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="mt-4 flex justify-end gap-8 text-lg font-semibold tabular-nums">
          <span>Total</span><span>{formatMoney(purchase.totalPaise)}</span>
        </p>
        {purchase.notes && <p className="mt-6 text-sm break-words"><span className="text-muted">Notes:</span> {purchase.notes}</p>}
      </article>
    </>
  );
}
