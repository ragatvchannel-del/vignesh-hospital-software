import { FlaskConical, Plus } from "lucide-react";
import Link from "next/link";
import { Mark } from "@/components/mark";
import type { LabOrderStatus } from "@/generated/prisma/enums";
import { formatMoney } from "@/features/billing/money";
import { dbDayLabel } from "@/features/billing/labels";
import { formatAge, GENDER_LABELS, patientNumber } from "@/features/patients/format";
import type { FullOrder, OrderRow } from "./queries";
import { FLAG_LABELS, labNumber, rangeText, SAMPLE_LABELS, STATUS_LABELS } from "./rules";

const BADGE: Record<LabOrderStatus, string> = {
  ORDERED: "bg-wait-soft text-wait",
  COLLECTED: "bg-info-soft text-info",
  REPORTED: "bg-brand-soft text-brand-dark",
  CANCELLED: "bg-danger-soft text-danger",
};

export function LabBadge({ status }: { status: LabOrderStatus }) {
  return <span className={`inline-block rounded px-2 py-0.5 text-xs font-medium whitespace-nowrap ${BADGE[status]}`}>{STATUS_LABELS[status]}</span>;
}

export function LabNav({ current, showTests }: { current: "/lab" | "/lab/tests"; showTests: boolean }) {
  const tabs = [{ href: "/lab", label: "Orders" }, ...(showTests ? [{ href: "/lab/tests", label: "Tests and prices" }] : [])];
  if (tabs.length === 1) return null;
  return (
    <nav aria-label="Lab" className="mb-5 flex gap-1 border-b border-line">
      {tabs.map((tab) => (
        <Link
          key={tab.href}
          href={tab.href}
          aria-current={tab.href === current ? "page" : undefined}
          className={`-mb-px border-b-2 px-3 py-2 text-sm ${tab.href === current ? "border-brand font-medium text-brand-dark" : "border-transparent text-muted hover:text-ink"}`}
        >
          {tab.label}
        </Link>
      ))}
    </nav>
  );
}

/** Not billed, part paid, or paid. */
export function BillState({ bill }: { bill: { totalPaise: number; paidPaise: number; cancelledAt: Date | null } | null }) {
  if (!bill || bill.cancelledAt) return <span className="text-wait">Not billed</span>;
  const due = bill.totalPaise - bill.paidPaise;
  return due > 0 ? <span className="text-danger">{formatMoney(due)} due</span> : <span className="text-muted">Paid</span>;
}

export function OrderList({ rows, empty }: { rows: OrderRow[]; empty: React.ReactNode }) {
  if (rows.length === 0) return <p className="card p-8 text-center text-muted">{empty}</p>;
  return (
    <ul className="card divide-y divide-line">
      {rows.map((row) => (
        <li key={row.id}>
          <Link
            href={`/lab/${row.id}`}
            className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-1 px-4 py-3.5 hover:bg-canvas sm:px-5 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,1.4fr)_9rem_7rem_9rem]"
          >
            <span className="min-w-0">
              <span className="block font-medium break-words">{row.patient.name}</span>
              <span className="block text-sm text-muted">{labNumber(row.number)} · {patientNumber(row.patient.number)}</span>
            </span>
            <span className="text-right lg:order-last"><LabBadge status={row.status} /></span>
            <span className="min-w-0 text-sm break-words max-lg:col-span-2">
              {row.items.map((item) => item.name).join(", ")}
              {row.note && <span className="block text-muted">{row.note}</span>}
            </span>
            <span className="text-sm text-muted max-lg:col-span-2">
              {dbDayLabel(row.createdAt)}
              {row.doctor && <span className="lg:block"><span className="lg:hidden"> · </span>{row.doctor.name}</span>}
            </span>
            <span className="text-sm max-lg:col-span-2">{row.status === "CANCELLED" ? null : <BillState bill={row.bill} />}</span>
          </Link>
        </li>
      ))}
    </ul>
  );
}

/** Lab orders on a patient or visit page. */
export function LabOrdersCard({ rows, newHref }: { rows: OrderRow[]; newHref?: string }) {
  return (
    <section className="card">
      <header className="flex flex-wrap items-center justify-between gap-2 px-5 pt-5 pb-3">
        <h2 className="flex items-center gap-2 text-lg font-medium"><FlaskConical size={18} aria-hidden className="text-brand" />Lab tests ({rows.length})</h2>
        {newHref && <Link href={newHref} className="button-quiet button-small"><Plus size={15} aria-hidden />Order lab tests</Link>}
      </header>
      {rows.length === 0 ? (
        <p className="px-5 pb-5 text-sm text-muted">No lab tests ordered.</p>
      ) : (
        <ul className="divide-y divide-line border-t border-line">
          {rows.map((row) => (
            <li key={row.id}>
              <Link href={`/lab/${row.id}`} className="flex flex-wrap items-center justify-between gap-2 px-5 py-3 hover:bg-canvas">
                <span className="min-w-0">
                  <span className="block text-sm font-medium break-words">{row.items.map((item) => item.name).join(", ")}</span>
                  <span className="block text-xs text-muted">{labNumber(row.number)} · {dbDayLabel(row.createdAt)}</span>
                </span>
                <LabBadge status={row.status} />
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

type Settings = { name: string; address: string | null; phone: string | null };

/** The report itself, used on screen, in print and on the patient's link. */
export function LabReport({ order, settings }: { order: FullOrder; settings: Settings }) {
  const { patient } = order;
  return (
    <article className="card space-y-6 p-6 sm:p-8 print:rounded-none print:border-0 print:p-0">
      <header className="flex flex-wrap items-start justify-between gap-4 border-b border-line pb-5">
        <div className="flex items-start gap-3">
          <Mark />
          <div>
            <h1 className="text-xl font-semibold">{settings.name}</h1>
            {settings.address && <p className="text-sm text-muted">{settings.address}</p>}
            {settings.phone && <p className="text-sm text-muted">Phone: {settings.phone}</p>}
          </div>
        </div>
        <div className="text-left text-sm sm:text-right">
          <p className="font-semibold">Laboratory report</p>
          <p className="text-muted">{labNumber(order.number)}</p>
        </div>
      </header>

      <dl className="grid gap-3 rounded-md bg-canvas px-4 py-3 text-sm sm:grid-cols-3 print:bg-transparent print:px-0">
        <div><dt className="text-muted">Patient</dt><dd className="font-medium">{patient.name}</dd></div>
        <div><dt className="text-muted">UHID</dt><dd className="font-medium">{patientNumber(patient.number)}</dd></div>
        <div><dt className="text-muted">Age / Gender</dt><dd className="font-medium">{formatAge(patient.dateOfBirth)}, {GENDER_LABELS[patient.gender]}</dd></div>
        <div><dt className="text-muted">Referred by</dt><dd className="font-medium">{order.doctor?.name ?? "Self"}</dd></div>
        <div><dt className="text-muted">Sample collected</dt><dd className="font-medium">{order.collectedAt ? dbDayLabel(order.collectedAt) : "—"}</dd></div>
        <div><dt className="text-muted">Reported</dt><dd className="font-medium">{order.reportedAt ? dbDayLabel(order.reportedAt) : "Not yet"}</dd></div>
      </dl>

      {order.items.map((item) => (
        <section key={item.id} className="break-inside-avoid">
          <h2 className="font-semibold">{item.name}</h2>
          <p className="text-xs text-muted">Sample: {SAMPLE_LABELS[item.sample]}{item.method && ` · Method: ${item.method}`}</p>
          <div className="mt-2 overflow-x-auto">
            <table className="w-full border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-line text-muted">
                  <th className="py-2 pr-3 font-medium">Test</th>
                  <th className="py-2 pr-3 font-medium">Result</th>
                  <th className="py-2 pr-3 font-medium">Unit</th>
                  <th className="py-2 font-medium">Normal value</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {item.results.map((row) => (
                  <tr key={row.id}>
                    <td className="py-2 pr-3 align-top">{row.name}</td>
                    <td className={`py-2 pr-3 align-top whitespace-nowrap ${row.flag ? "font-semibold text-danger print:text-black" : ""}`}>
                      {row.value ?? "—"}
                      {row.flag && <span className="ml-1.5 text-xs">({FLAG_LABELS[row.flag]})</span>}
                    </td>
                    <td className="py-2 pr-3 align-top text-muted">{row.unit}</td>
                    <td className="py-2 align-top text-muted">{rangeText(row)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      ))}

      {order.remarks && (
        <div className="border-t border-line pt-4">
          <h2 className="text-sm font-medium text-muted">Remarks</h2>
          <p className="mt-1 whitespace-pre-wrap">{order.remarks}</p>
        </div>
      )}

      <footer className="flex flex-wrap items-end justify-between gap-4 border-t border-line pt-5 text-sm">
        <p className="text-muted">Results outside the normal range are marked. Please show this report to your doctor.</p>
        {order.reportedBy && (
          <p className="text-right"><span className="block font-medium">{order.reportedBy.name}</span><span className="text-muted">Lab</span></p>
        )}
      </footer>
    </article>
  );
}
