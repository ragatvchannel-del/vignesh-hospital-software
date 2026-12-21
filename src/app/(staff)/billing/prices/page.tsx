import type { Metadata } from "next";
import Link from "next/link";
import { PageHeader } from "@/components/page-header";
import { formatMoney, formatRate } from "@/features/billing/money";
import { ServiceForm } from "@/features/billing/price-forms";
import { DEPARTMENT_LABELS, departmentsFor, PRICE_ROLES } from "@/features/billing/rules";
import { db } from "@/lib/db";
import { requireModule } from "@/lib/session";

export const metadata: Metadata = { title: "Price list" };

type Props = { searchParams: Promise<{ department?: string | string[] }> };

export default async function PricesPage({ searchParams }: Props) {
  const user = await requireModule("billing", PRICE_ROLES);
  const departments = departmentsFor(user.role);
  const wanted = (await searchParams).department;
  const department = departments.find((option) => option === wanted) ?? departments[0];
  const services = await db.service.findMany({ where: { department }, orderBy: [{ active: "desc" }, { name: "asc" }] });

  return (
    <>
      <PageHeader title="Price list">Changing a price does not change bills already made.</PageHeader>
      {departments.length > 1 && (
        <nav aria-label="Departments" className="mb-5 flex flex-wrap gap-2">
          {departments.map((option) => (
            <Link
              key={option}
              href={`/billing/prices?department=${option}`}
              aria-current={option === department ? "page" : undefined}
              className={`button-quiet ${option === department ? "border-brand bg-brand-soft text-brand-dark" : ""}`}
            >
              {DEPARTMENT_LABELS[option]}
            </Link>
          ))}
        </nav>
      )}
      <section className="card mb-6 p-5"><ServiceForm key={department} department={department} /></section>
      {services.length === 0 ? (
        <p className="card p-8 text-center text-muted">No {DEPARTMENT_LABELS[department].toLowerCase()} prices yet.</p>
      ) : (
        <ul className="card divide-y divide-line">
          {services.map((item) => (
            <li key={item.id}>
              <details>
                <summary className="flex items-center justify-between gap-4 px-5 py-3.5 hover:bg-canvas">
                  <span className="min-w-0">
                    <span className={`font-medium break-words ${item.active ? "" : "text-muted"}`}>{item.name}</span>
                    <span className="block text-sm text-muted">
                      {[!item.active && "Not in use", item.gstRateBp > 0 && `${formatRate(item.gstRateBp)} GST`, item.taxCode && `HSN/SAC ${item.taxCode}`].filter(Boolean).join(", ")}
                    </span>
                  </span>
                  <span className="flex shrink-0 items-center gap-5">
                    <span className="font-medium tabular-nums">{formatMoney(item.pricePaise)}</span>
                    <span className="text-sm font-medium text-brand">Edit</span>
                  </span>
                </summary>
                <div className="border-t border-line bg-canvas p-5"><ServiceForm department={department} item={item} /></div>
              </details>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
