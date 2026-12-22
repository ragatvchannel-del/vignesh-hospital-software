import { FlaskConical } from "lucide-react";
import Link from "next/link";
import { labCounts } from "@/features/lab/queries";
import { Panel } from "./panel";

export async function LabPanel() {
  const counts = await labCounts();
  const rows = [
    { label: "Samples to collect", count: counts.toCollect, href: "/lab", tone: "text-wait" },
    { label: "Results to enter", count: counts.toReport, href: "/lab?status=COLLECTED", tone: "text-info" },
    { label: "Reports finished today", count: counts.reportedToday, href: "/lab?status=REPORTED", tone: "text-brand-dark" },
  ];
  return (
    <Panel title="Lab" icon={FlaskConical} link={{ href: "/lab", label: "Lab" }}>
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
