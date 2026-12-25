import { PackagePlus } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { PageHeader } from "@/components/page-header";
import { dbDayLabel } from "@/features/billing/labels";
import { formatMoney } from "@/features/billing/money";
import { StockNav } from "@/features/stock/parts";
import { listPurchases } from "@/features/stock/queries";
import { LIST_SHOWN } from "@/features/stock/rules";
import { dbToDay, formatDay } from "@/lib/dates";
import { requireModule } from "@/lib/session";

export const metadata: Metadata = { title: "Purchases" };

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

export default async function PurchasesPage({ searchParams }: Props) {
  await requireModule("stock");
  const params = await searchParams;
  const query = typeof params.find === "string" ? params.find.trim().slice(0, 100) : "";
  const purchases = await listPurchases(query);

  return (
    <>
      <PageHeader title="Stock and purchase" actions={<Link href="/stock/purchases/new" className="button"><PackagePlus size={18} aria-hidden />Purchase entry</Link>}>
        Supplier invoices entered into stock
      </PageHeader>
      <StockNav current="/stock/purchases" />

      <div className="mb-3 flex flex-wrap items-end justify-between gap-4">
        <h2 className="text-base font-semibold">
          {query ? `Purchases matching "${query}"` : "Latest purchases"} ({purchases.length === LIST_SHOWN ? `latest ${LIST_SHOWN}` : purchases.length})
        </h2>
        <form className="flex min-w-0 flex-1 basis-72 items-end gap-2 sm:max-w-md">
          <label className="label min-w-0 flex-1">
            <span className="sr-only">Find a purchase</span>
            <input name="find" type="search" className="field mt-0" placeholder="Invoice number or supplier" defaultValue={query} />
          </label>
          <button type="submit" className="button-quiet">Find</button>
        </form>
      </div>

      {purchases.length === 0 ? (
        <p className="card p-8 text-center text-muted">{query ? "No purchase matches." : "No purchases entered yet."}</p>
      ) : (
        <ul className="card divide-y divide-line">
          {purchases.map((purchase) => (
            <li key={purchase.id}>
              <Link
                href={`/stock/purchases/${purchase.id}`}
                className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-1 px-5 py-3.5 hover:bg-canvas md:grid-cols-[minmax(0,1fr)_10rem_7rem_9rem]"
              >
                <span className="min-w-0">
                  <span className="block font-medium break-words">{purchase.supplier.name}</span>
                  <span className="block text-sm text-muted">Invoice {purchase.invoiceNumber}, dated {formatDay(dbToDay(purchase.invoiceDate))}</span>
                </span>
                <span className="text-sm text-muted max-md:hidden">{dbDayLabel(purchase.createdAt)}</span>
                <span className="text-sm max-md:hidden">{purchase._count.batches} {purchase._count.batches === 1 ? "line" : "lines"}</span>
                <span className="text-right font-medium tabular-nums">{formatMoney(purchase.totalPaise)}</span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
