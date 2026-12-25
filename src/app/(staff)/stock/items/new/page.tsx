import type { Metadata } from "next";
import Link from "next/link";
import { CenteredPage } from "@/components/centered-page";
import { PageHeader } from "@/components/page-header";
import { ItemForm } from "@/features/stock/forms";
import { pharmacyPrices } from "@/features/stock/queries";
import { requireModule } from "@/lib/session";

export const metadata: Metadata = { title: "New stock item" };

export default async function NewItemPage() {
  await requireModule("stock");
  const prices = await pharmacyPrices();
  return (
    <CenteredPage width="wide">
      <PageHeader title="New stock item">
        Add the item once. Its batches come in through purchase entry or opening stock.{" "}
        <Link href="/stock" className="link">Back to stock</Link>
      </PageHeader>
      <section className="card p-5 sm:p-6"><ItemForm prices={prices} /></section>
      {prices.length === 0 && (
        <p className="mt-4 text-sm text-muted">
          To sell it through billing, first add its price to the <Link href="/billing/prices?department=PHARMACY" className="link">pharmacy price list</Link>.
        </p>
      )}
    </CenteredPage>
  );
}
