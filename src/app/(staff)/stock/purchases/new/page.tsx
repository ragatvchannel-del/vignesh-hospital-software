import type { Metadata } from "next";
import Link from "next/link";
import { PageHeader } from "@/components/page-header";
import { PurchaseForm } from "@/features/stock/purchase-form";
import { today } from "@/lib/dates";
import { db } from "@/lib/db";
import { requireModule } from "@/lib/session";

export const metadata: Metadata = { title: "Purchase entry" };

export default async function NewPurchasePage() {
  await requireModule("stock");
  const [suppliers, items] = await Promise.all([
    db.supplier.findMany({ where: { active: true }, select: { id: true, name: true }, orderBy: { name: "asc" } }),
    db.stockItem.findMany({ where: { active: true }, select: { id: true, name: true, unit: true }, orderBy: { name: "asc" } }),
  ]);
  return (
    <>
      <PageHeader title="Purchase entry">
        Enter a supplier&apos;s invoice. Saving adds every batch to stock.{" "}
        <Link href="/stock/purchases" className="link">Back to purchases</Link>
      </PageHeader>
      <PurchaseForm suppliers={suppliers} items={items} today={today()} />
    </>
  );
}
