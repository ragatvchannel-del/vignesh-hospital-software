import { ExternalLink, MessageCircle, Receipt } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { PageHeader } from "@/components/page-header";
import { canOpen } from "@/config/modules";
import { formatMoney } from "@/features/billing/money";
import { dbDayLabel } from "@/features/billing/labels";
import { getSettings } from "@/features/billing/queries";
import { billNumber, departmentsFor } from "@/features/billing/rules";
import { CopyLink } from "@/features/consultation/copy-link";
import { whatsappLink } from "@/features/crm/rules";
import { CollectButton, ReasonAction, ResultsForm } from "@/features/lab/forms";
import { BillState, LabBadge, LabReport } from "@/features/lab/parts";
import { getOrder } from "@/features/lab/queries";
import { CANCEL_ROLES, labNumber, SAMPLE_LABELS, WORK_ROLES } from "@/features/lab/rules";
import { formatAge, GENDER_LABELS, patientNumber } from "@/features/patients/format";
import { requireModule } from "@/lib/session";
import { siteUrl } from "@/lib/site";

export const metadata: Metadata = { title: "Lab order" };

/** Shown after an action moves the order on, since its form is gone by then. */
const DONE: Record<string, string> = {
  collected: "Sample collected. Enter the results when they are ready.",
  reported: "Report finished. Send the link to the patient or print it.",
  reopened: "Report opened for correction. The patient's link works again once you finish it.",
  cancelled: "Order cancelled.",
};

type Props = {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

export default async function LabOrderPage({ params, searchParams }: Props) {
  const user = await requireModule("lab");
  const [order, settings, origin] = await Promise.all([getOrder((await params).id), getSettings(), siteUrl()]);
  if (!order) notFound();
  const query = await searchParams;
  const justOrdered = query.ordered === "1";
  const done = typeof query.done === "string" ? DONE[query.done] : undefined;

  const { patient } = order;
  const worker = WORK_ROLES.includes(user.role);
  const canBill = canOpen(user.role, "billing") && departmentsFor(user.role).includes("LAB");
  const liveBill = order.bill && !order.bill.cancelledAt ? order.bill : null;
  const open = order.status === "ORDERED" || order.status === "COLLECTED";
  const reportUrl = `${origin}/lab-report/${order.code}`;
  const tests = order.items.map((item) => item.name).join(", ");
  const total = order.items.length;

  const details = [
    ["Ordered", `${dbDayLabel(order.createdAt)} by ${order.orderedBy.name}`],
    ["Asked for by", order.doctor?.name ?? "No doctor"],
    ["Note for the lab", order.note],
    ["Sample collected", order.collectedAt && `${dbDayLabel(order.collectedAt)}${order.collectedBy ? ` by ${order.collectedBy.name}` : ""}`],
    ["Report finished", order.reportedAt && `${dbDayLabel(order.reportedAt)}${order.reportedBy ? ` by ${order.reportedBy.name}` : ""}`],
    ["Cancelled because", order.cancelReason],
  ].filter((row): row is [string, string] => Boolean(row[1]));

  return (
    <>
      <PageHeader title={`${labNumber(order.number)}: ${patient.name}`}>
        {patientNumber(patient.number)}, {GENDER_LABELS[patient.gender]}, {formatAge(patient.dateOfBirth)}.{" "}
        {canOpen(user.role, "patients") && <Link href={`/patients/${patient.id}`} className="link">Open patient record</Link>}
        {order.appointment && canOpen(user.role, "appointments") && (
          <> · <Link href={`/appointments/${order.appointment.id}`} className="link">Visit, token {order.appointment.token}</Link></>
        )}
      </PageHeader>

      {done && <p className="mb-5 rounded-md bg-brand-soft px-4 py-3 text-sm text-brand-dark">{done}</p>}
      {justOrdered && (
        <p className="mb-5 rounded-md bg-brand-soft px-4 py-3 text-sm text-brand-dark">
          Lab order saved. {canBill && !liveBill ? "Make the bill, then send the patient to the lab." : "The lab will collect the sample."}
        </p>
      )}

      <div className="grid items-start gap-6 lg:grid-cols-[22rem_minmax(0,1fr)]">
        <div className="space-y-6">
          <section className="card space-y-5 p-5">
            <LabBadge status={order.status} />
            <dl className="space-y-4">
              {details.map(([term, value]) => (
                <div key={term}>
                  <dt className="text-sm text-muted">{term}</dt>
                  <dd className="break-words whitespace-pre-line">{value}</dd>
                </div>
              ))}
            </dl>
            {worker && order.status === "ORDERED" && <CollectButton orderId={order.id} />}
            {CANCEL_ROLES.includes(user.role) && open && <ReasonAction orderId={order.id} kind="cancel" />}
            {worker && order.status === "REPORTED" && <ReasonAction orderId={order.id} kind="reopen" />}
          </section>

          {order.status !== "CANCELLED" && (
            <section className="card space-y-3 p-5">
              <h2 className="flex items-center gap-2 text-lg font-medium"><Receipt size={18} aria-hidden className="text-brand" />Bill</h2>
              {liveBill ? (
                <p>
                  {canBill ? <Link href={`/billing/${liveBill.id}`} className="link">Bill {billNumber(liveBill)}</Link> : `Bill ${billNumber(liveBill)}`}
                  {": "}{formatMoney(liveBill.totalPaise)}, <BillState bill={liveBill} />
                </p>
              ) : (
                <>
                  <p className="text-wait">Not billed yet.</p>
                  {canBill
                    ? <Link href={`/billing/new?labOrder=${order.id}`} className="button-quiet button-small">Make bill</Link>
                    : <p className="text-sm text-muted">The front desk or the lab makes the bill.</p>}
                </>
              )}
            </section>
          )}
        </div>

        <div className="min-w-0 space-y-6">
          {order.status === "ORDERED" && (
            <section className="card p-5">
              <h2 className="mb-3 text-lg font-medium">Tests ({total})</h2>
              <ul className="divide-y divide-line">
                {order.items.map((item) => (
                  <li key={item.id} className="flex justify-between gap-3 py-2.5">
                    <span>{item.name}</span>
                    <span className="text-muted">{SAMPLE_LABELS[item.sample]} sample</span>
                  </li>
                ))}
              </ul>
              <p className="mt-3 text-sm text-muted">{worker ? "Collect the samples, then press Sample collected." : "Waiting for the lab to collect the sample."}</p>
            </section>
          )}

          {order.status === "COLLECTED" && (worker ? (
            <ResultsForm orderId={order.id} items={order.items} remarks={order.remarks ?? ""} />
          ) : (
            <p className="card p-8 text-center text-muted">The lab is working on {tests}. The report shows here when it is finished.</p>
          ))}

          {order.status === "REPORTED" && (
            <>
              <section className="card flex flex-wrap items-center gap-2 p-4">
                <Link href={`/lab-report/${order.code}`} target="_blank" className="button-quiet button-small"><ExternalLink size={15} aria-hidden />Open and print</Link>
                <CopyLink url={reportUrl} label="Copy report link" compact />
                <a
                  href={whatsappLink(patient.phone, `Dear ${patient.name}, your lab report (${tests}) from ${settings.name} is ready. Open it here: ${reportUrl}`)}
                  target="_blank"
                  rel="noreferrer"
                  className="button-quiet button-small border-[#25D366]/40 text-[#128C7E] hover:border-[#25D366]"
                >
                  <MessageCircle size={15} aria-hidden />Send on WhatsApp
                </a>
              </section>
              <LabReport order={order} settings={settings} />
            </>
          )}

          {order.status === "CANCELLED" && <p className="card p-8 text-center text-muted">This order was cancelled.</p>}
        </div>
      </div>
    </>
  );
}
