import { IndianRupee } from "lucide-react";
import Link from "next/link";
import { emiTotals, listEmiPlans } from "@/features/billing/emi-queries";
import { formatMoney } from "@/features/billing/money";
import { collectionOn, unpaidTotal } from "@/features/billing/queries";
import { METHOD_LABELS } from "@/features/billing/rules";
import type { Role } from "@/generated/prisma/enums";
import { today } from "@/lib/dates";
import { Panel } from "./panel";

export async function CollectionPanel({ viewer }: { viewer: { id: string; role: Role } }) {
  const day = today();
  const [{ everyone, total, byMethod }, unpaid, plans] = await Promise.all([collectionOn(viewer, day), unpaidTotal(viewer), listEmiPlans(viewer.role, day)]);
  const emi = emiTotals(plans, day);
  return (
    <Panel title={everyone ? "Collected today" : "Collected by you today"} icon={IndianRupee} link={{ href: "/billing", label: "Billing" }}>
      <p className="px-5 pb-4 text-3xl font-semibold tracking-tight">{formatMoney(total)}</p>
      <dl className="divide-y divide-line border-t border-line">
        {byMethod.map(({ method, paise }) => (
          <div key={method} className="flex justify-between gap-4 px-5 py-3">
            <dt>{METHOD_LABELS[method]}</dt>
            <dd className="font-medium tabular-nums">{formatMoney(paise)}</dd>
          </div>
        ))}
        <div className="flex justify-between gap-4 px-5 py-3">
          <dt>{unpaid.count > 0 ? <Link href="/billing?show=unpaid" className="link">{unpaid.count} unpaid {unpaid.count === 1 ? "bill" : "bills"}</Link> : "Unpaid bills"}</dt>
          <dd className="font-medium tabular-nums">{unpaid.count > 0 ? formatMoney(unpaid.paise) : "None"}</dd>
        </div>
        {emi.activeCount > 0 && (
          <div className="flex justify-between gap-4 px-5 py-3">
            <dt>
              {emi.overdueCount > 0
                ? <Link href="/billing/emi?show=overdue" className="link text-danger">Instalments overdue, {emi.overdueCount} {emi.overdueCount === 1 ? "plan" : "plans"}</Link>
                : <Link href="/billing/emi" className="link">Instalments overdue</Link>}
            </dt>
            <dd className={`font-medium tabular-nums ${emi.overduePaise > 0 ? "text-danger" : ""}`}>{emi.overduePaise > 0 ? formatMoney(emi.overduePaise) : "None"}</dd>
          </div>
        )}
      </dl>
    </Panel>
  );
}
