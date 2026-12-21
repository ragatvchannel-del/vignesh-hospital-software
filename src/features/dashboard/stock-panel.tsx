import { Package } from "lucide-react";
import Link from "next/link";
import { formatMoney } from "@/features/billing/money";
import { stockAlerts } from "@/features/stock/queries";
import { EXPIRY_WARNING_DAYS } from "@/features/stock/rules";
import { Panel } from "./panel";

export async function StockPanel() {
  const alerts = await stockAlerts();
  const rows = [
    { label: "Out of stock", count: alerts.out, href: "/stock?show=low", tone: "text-danger" },
    { label: "Running low", count: alerts.low, href: "/stock?show=low", tone: "text-wait" },
    { label: `Expiring in ${EXPIRY_WARNING_DAYS} days`, count: alerts.expiring, href: "/stock?show=expiring", tone: "text-wait" },
    { label: "Expired, to write off", count: alerts.expired, href: "/stock?show=expired", tone: "text-danger" },
  ];
  return (
    <Panel
      title="Stock"
      icon={Package}
      link={{ href: "/stock", label: "Stock" }}
      empty={alerts.items === 0 && "No stock items yet. Add medicines on the stock page to track batches and expiry."}
    >
      <p className="px-5 pb-4">
        <span className="block text-3xl font-semibold tracking-tight">{formatMoney(alerts.valuePaise)}</span>
        <span className="text-sm text-muted">Value at cost, {alerts.items} {alerts.items === 1 ? "item" : "items"} in use</span>
      </p>
      <dl className="divide-y divide-line border-t border-line">
        {rows.map(({ label, count, href, tone }) => (
          <div key={label} className="flex justify-between gap-4 px-5 py-3">
            <dt>{count > 0 ? <Link href={href} className="link">{label}</Link> : label}</dt>
            <dd className={`font-medium tabular-nums ${count > 0 ? tone : "text-muted"}`}>{count > 0 ? count : "None"}</dd>
          </div>
        ))}
      </dl>
    </Panel>
  );
}
