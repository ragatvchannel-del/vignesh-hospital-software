import { Plus } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { AutoRefresh } from "@/components/auto-refresh";
import { PageHeader } from "@/components/page-header";
import { LabNav, OrderList } from "@/features/lab/parts";
import { labCounts, listOrders, ORDERS_SHOWN } from "@/features/lab/queries";
import { ORDER_ROLES, STATUS_LABELS, STATUSES, TEST_ROLES } from "@/features/lab/rules";
import type { LabOrderStatus } from "@/generated/prisma/enums";
import { requireModule } from "@/lib/session";

export const metadata: Metadata = { title: "Lab" };

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

export default async function LabPage({ searchParams }: Props) {
  const user = await requireModule("lab");
  const params = await searchParams;
  const query = typeof params.find === "string" ? params.find.trim().slice(0, 100) : "";
  const tab: LabOrderStatus = STATUSES.find((status) => status === params.status) ?? "ORDERED";
  const [rows, counts] = await Promise.all([listOrders({ status: query ? undefined : tab, query }), labCounts()]);
  const waiting: Partial<Record<LabOrderStatus, number>> = { ORDERED: counts.toCollect, COLLECTED: counts.toReport };

  return (
    <>
      <AutoRefresh seconds={60} />
      <PageHeader
        title="Lab"
        actions={ORDER_ROLES.includes(user.role) && <Link href="/lab/new" className="button"><Plus size={18} aria-hidden />New lab order</Link>}
      >
        Test orders, samples, results and reports
      </PageHeader>
      <LabNav current="/lab" showTests={TEST_ROLES.includes(user.role)} />

      <div className="mb-4 flex flex-wrap items-end justify-between gap-4">
        <div className="flex flex-wrap gap-1.5" role="group" aria-label="Status">
          {STATUSES.map((status) => (
            <Link
              key={status}
              href={status === "ORDERED" ? "/lab" : `/lab?status=${status}`}
              aria-current={status === tab && !query ? "page" : undefined}
              className={`rounded-full border px-3 py-1 text-sm ${status === tab && !query ? "border-brand bg-brand-soft font-medium text-brand-dark" : "border-line bg-surface text-muted hover:text-ink"}`}
            >
              {STATUS_LABELS[status]}{waiting[status] ? ` (${waiting[status]})` : ""}
            </Link>
          ))}
        </div>
        <form className="flex min-w-0 flex-1 basis-72 items-end gap-2 sm:max-w-md">
          <label className="label min-w-0 flex-1">
            Find
            <input name="find" type="search" className="field" placeholder="Name, phone, VH or LAB number" defaultValue={query} />
          </label>
          <button type="submit" className="button-quiet">Find</button>
        </form>
      </div>

      <h2 className="mb-3 text-base font-semibold">
        {query ? `Matching "${query}"` : STATUS_LABELS[tab]} ({rows.length === ORDERS_SHOWN ? `latest ${ORDERS_SHOWN}` : rows.length})
      </h2>
      <OrderList
        rows={rows}
        empty={query ? "No lab order matches." : tab === "ORDERED" ? "No samples waiting to be collected." : tab === "COLLECTED" ? "No results waiting to be entered." : "Nothing here."}
      />
    </>
  );
}
