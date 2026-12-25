import type { Metadata } from "next";
import { PageHeader } from "@/components/page-header";
import { formatMoney } from "@/features/billing/money";
import { SupplierForm } from "@/features/stock/forms";
import { StockNav } from "@/features/stock/parts";
import { db } from "@/lib/db";
import { requireModule } from "@/lib/session";

export const metadata: Metadata = { title: "Suppliers" };

export default async function SuppliersPage() {
  await requireModule("stock");
  const [suppliers, totals] = await Promise.all([
    db.supplier.findMany({ orderBy: [{ active: "desc" }, { name: "asc" }] }),
    db.purchase.groupBy({ by: ["supplierId"], _sum: { totalPaise: true }, _count: true }),
  ]);

  return (
    <>
      <PageHeader title="Stock and purchase">Companies the hospital buys from</PageHeader>
      <StockNav current="/stock/suppliers" />
      <section className="card mb-8 p-5 sm:p-6">
        <h2 className="mb-4 text-base font-semibold">Add a supplier</h2>
        <SupplierForm />
      </section>

      <h2 className="mb-3 text-base font-semibold">Suppliers ({suppliers.length})</h2>
      {suppliers.length === 0 ? (
        <p className="card p-8 text-center text-muted">No suppliers yet.</p>
      ) : (
        <ul className="card divide-y divide-line">
          {suppliers.map((supplier) => {
            const bought = totals.find((row) => row.supplierId === supplier.id);
            return (
              <li key={supplier.id}>
                <details>
                  <summary className="flex items-center justify-between gap-4 px-5 py-3.5 hover:bg-canvas">
                    <span className="min-w-0">
                      <span className={`block font-medium break-words ${supplier.active ? "" : "text-muted"}`}>{supplier.name}</span>
                      <span className="block text-sm text-muted break-words">
                        {[!supplier.active && "Not in use", supplier.phone, supplier.gstin && `GSTIN ${supplier.gstin}`].filter(Boolean).join(", ") || "No details"}
                      </span>
                    </span>
                    <span className="flex shrink-0 items-center gap-5">
                      <span className="text-right text-sm">
                        <span className="block font-medium tabular-nums">{formatMoney(bought?._sum.totalPaise ?? 0)}</span>
                        <span className="block text-muted">{bought?._count ?? 0} {bought?._count === 1 ? "invoice" : "invoices"}</span>
                      </span>
                      <span className="text-sm font-medium text-brand">Edit</span>
                    </span>
                  </summary>
                  <div className="border-t border-line bg-canvas p-5"><SupplierForm supplier={supplier} /></div>
                </details>
              </li>
            );
          })}
        </ul>
      )}
    </>
  );
}
