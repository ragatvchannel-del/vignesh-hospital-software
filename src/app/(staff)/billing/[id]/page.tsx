import { CircleCheck } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { after } from "next/server";
import { PageHeader } from "@/components/page-header";
import { canOpen } from "@/config/modules";
import { CancelBillForm, PaymentForm, PrintButton } from "@/features/billing/bill-actions";
import { autopayReady, runAutopay } from "@/features/billing/autopay";
import { AutopayCard } from "@/features/billing/autopay-parts";
import { isLiveMandate, OPEN_CHARGE_STATUSES } from "@/features/billing/autopay-rules";
import { BillStatus } from "@/features/billing/bill-list";
import { planProgress } from "@/features/billing/emi";
import { EmiPlanForm, StopPlanForm } from "@/features/billing/emi-forms";
import { EmiSchedule, ReminderLink } from "@/features/billing/emi-parts";
import { dbDayLabel } from "@/features/billing/labels";
import { formatMoney, formatRate } from "@/features/billing/money";
import { PayLinkCard } from "@/features/billing/pay-link-parts";
import { isOpenLink, linkAllowed } from "@/features/billing/pay-link-rules";
import { payLinksReady, runPayLinks } from "@/features/billing/pay-links";
import { billScope, getSettings } from "@/features/billing/queries";
import { billNumber, DEPARTMENT_LABELS, isManager, METHOD_LABELS } from "@/features/billing/rules";
import { labNumber } from "@/features/lab/rules";
import { patientNumber } from "@/features/patients/format";
import { formatExpiry } from "@/features/stock/rules";
import { dbToDay, formatDay, today } from "@/lib/dates";
import { db } from "@/lib/db";
import { requireModule } from "@/lib/session";
import { siteUrl } from "@/lib/site";

export const metadata: Metadata = { title: "Bill" };

const DONE: Record<string, string> = {
  emi: "The instalment plan has started. Print the bill to give the customer the schedule.",
  "emi-stopped": "The instalment plan is stopped. Anything still due stays on the bill.",
  autopay: "The AutoPay approval link is ready. The customer approves it in their UPI app.",
  "autopay-checked": "Checked with Cashfree. Everything below is up to date.",
  "autopay-stopped": "UPI AutoPay is stopped. Instalments are collected at the counter again.",
  link: "The payment link is ready. Send it to the customer, or let them scan the QR code.",
  "link-checked": "Checked with Cashfree. Everything below is up to date.",
  "link-cancelled": "The payment link is cancelled.",
  "link-paid": "The customer had already paid through the link, so it was recorded instead of cancelled.",
};

export default async function BillPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const user = await requireModule("billing");
  const [bill, settings] = await Promise.all([
    db.bill.findFirst({
      where: { AND: [{ id: (await params).id }, billScope(user.role)] },
      include: {
        items: { orderBy: { position: "asc" } },
        payments: { orderBy: { createdAt: "asc" }, include: { takenBy: { select: { name: true } } } },
        patient: { select: { number: true } },
        appointment: { select: { doctor: { select: { name: true } } } },
        labOrder: { select: { id: true, number: true } },
        madeBy: { select: { name: true } },
        cancelledBy: { select: { name: true } },
        paymentLinks: { orderBy: { createdAt: "desc" } },
        emiPlans: {
          orderBy: { createdAt: "desc" },
          include: {
            instalments: true, madeBy: { select: { name: true } }, cancelledBy: { select: { name: true } },
            mandates: { orderBy: { createdAt: "desc" }, include: { charges: { include: { instalment: { select: { number: true } } } } } },
          },
        },
        stockMoves: {
          where: { kind: "SOLD" },
          orderBy: { createdAt: "asc" },
          select: { quantity: true, batch: { select: { batchNumber: true, expiry: true, item: { select: { serviceId: true } } } } },
        },
      },
    }),
    getSettings(),
  ]);
  if (!bill) notFound();

  const number = billNumber(bill);
  // Which batches each billed medicine came from, as printed on pharmacy bills.
  const batchesOf = (serviceId: string | null) =>
    bill.stockMoves
      .filter((move) => serviceId && move.batch.item.serviceId === serviceId)
      .map((move) => `Batch ${move.batch.batchNumber}, exp. ${formatExpiry(dbToDay(move.batch.expiry))}`);
  const due = bill.totalPaise - bill.paidPaise;
  const title = !bill.taxed ? "Bill" : bill.taxPaise > 0 ? "Tax invoice" : "Bill of supply";
  const showTax = bill.taxPaise > 0;
  const day = today();
  const done = DONE[String((await searchParams).done)];
  const plan = bill.emiPlans.find((p) => !p.cancelledAt) ?? null;
  const stopped = bill.emiPlans.filter((p) => p.cancelledAt);
  const progress = plan
    ? planProgress(plan, bill.paidPaise, plan.instalments.map((row) => ({ ...row, dueOn: dbToDay(row.dueOn) })), day)
    : null;
  // Money AutoPay is already collecting is not asked for again at the counter.
  const coming = (plan?.mandates ?? []).flatMap((m) => m.charges).filter((c) => OPEN_CHARGE_STATUSES.includes(c.status) && !c.billPaymentId);
  const comingPaise = coming.reduce((sum, c) => sum + c.amountPaise, 0);
  const counterPaise = Math.max(due - comingPaise, 0);
  // What to collect at the counter: instalments due now that AutoPay is not already collecting, else the next such one.
  const covered = new Set(coming.map((c) => c.instalmentId));
  const counterRows = progress && plan
    ? progress.rows.filter((row) => row.owingPaise > 0 && !covered.has(plan.instalments.find((i) => i.number === row.number)?.id ?? ""))
    : [];
  const dueNowRows = counterRows.filter((row) => row.dueOn <= day);
  const suggestedRaw = !progress ? due
    : dueNowRows.length ? dueNowRows.reduce((sum, row) => sum + row.owingPaise, 0)
    : counterRows[0]?.owingPaise ?? counterPaise;
  const suggested = Math.min(suggestedRaw, counterPaise);
  if (plan?.mandates.some((m) => isLiveMandate(m.status))) after(() => runAutopay());
  const openLinks = bill.paymentLinks.filter((l) => isOpenLink(l.status));
  const linkPaise = openLinks.reduce((sum, l) => sum + l.amountPaise, 0);
  const linkRoom = bill.cancelledAt || !linkAllowed(bill.department) ? 0 : Math.max(counterPaise - linkPaise, 0);
  if (openLinks.length) after(() => runPayLinks());
  const showLinks = bill.paymentLinks.length > 0 || (payLinksReady() && linkRoom > 0);
  const site = plan || showLinks ? await siteUrl() : "";

  return (
    <>
      <div className="print:hidden">
        <PageHeader
          title={`Bill ${number}`}
          actions={<><Link href="/billing/new" className="button-quiet">New bill</Link><PrintButton /></>}
        >
          <BillStatus bill={bill} />
        </PageHeader>
      </div>

      {done && <p className="mb-5 rounded-lg bg-brand-soft px-4 py-3 text-sm text-brand-dark print:hidden">{done}</p>}
      <div className="grid grid-cols-1 items-start gap-6 xl:grid-cols-[minmax(0,1fr)_22rem] print:block">
        <article className="card p-5 sm:p-8 print:border-0 print:p-0 print:text-[10.5pt]">
          <header className="flex flex-wrap justify-between gap-5 border-b-2 border-brand pb-5 print:flex-nowrap">
            <div className="min-w-0">
              <p className="text-2xl font-semibold tracking-tight">{settings.name}</p>
              {settings.address && <p className="text-sm whitespace-pre-line">{settings.address}</p>}
              {settings.phone && <p className="text-sm">Phone: {settings.phone}</p>}
              {bill.gstin && <p className="text-sm">GSTIN: {bill.gstin}</p>}
            </div>
            <div className="sm:text-right print:text-right">
              <p className="text-base font-semibold">{title}</p>
              <p className="text-sm tabular-nums">No. {number}</p>
              <p className="text-sm">{dbDayLabel(bill.createdAt)}</p>
            </div>
          </header>

          {bill.cancelledAt && (
            <p className="mt-5 rounded-lg border border-danger bg-danger-soft px-4 py-3 text-danger">
              <strong>CANCELLED</strong> on {dbDayLabel(bill.cancelledAt)} by {bill.cancelledBy?.name}: {bill.cancelReason}
            </p>
          )}

          <div className="flex flex-wrap justify-between gap-4 py-5 text-sm">
            <div>
              <p className="text-base font-medium break-words">{bill.customerName}</p>
              <p>{[bill.patient && patientNumber(bill.patient.number), bill.customerPhone].filter(Boolean).join(", ")}</p>
            </div>
            <div className="sm:text-right">
              <p>{DEPARTMENT_LABELS[bill.department]}</p>
              {bill.appointment && <p>Consulting: {bill.appointment.doctor.name}</p>}
              {bill.labOrder && (
                <p>
                  Lab order{" "}
                  {canOpen(user.role, "lab")
                    ? <Link href={`/lab/${bill.labOrder.id}`} className="link print:no-underline">{labNumber(bill.labOrder.number)}</Link>
                    : labNumber(bill.labOrder.number)}
                </p>
              )}
            </div>
          </div>

          <div className="overflow-x-auto print:overflow-visible">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-y border-line text-left">
                  <th scope="col" className="py-2 pr-3 font-medium">Item</th>
                  <th scope="col" className="px-3 py-2 text-right font-medium">Qty</th>
                  <th scope="col" className="px-3 py-2 text-right font-medium">Price</th>
                  {showTax && <th scope="col" className="px-3 py-2 text-right font-medium">GST</th>}
                  <th scope="col" className="py-2 pl-3 text-right font-medium">Amount</th>
                </tr>
              </thead>
              <tbody>
                {bill.items.map((item) => (
                  <tr key={item.id} className="border-b border-line align-top tabular-nums break-inside-avoid">
                    <td className="py-2.5 pr-3 break-words">
                      {item.name}
                      {item.taxCode && bill.taxed && <span className="block text-xs text-muted">HSN/SAC {item.taxCode}</span>}
                      {batchesOf(item.serviceId).map((batch) => <span key={batch} className="block text-xs text-muted">{batch}</span>)}
                    </td>
                    <td className="px-3 py-2.5 text-right">{item.quantity}</td>
                    <td className="px-3 py-2.5 text-right whitespace-nowrap">{formatMoney(item.unitPricePaise)}</td>
                    {showTax && <td className="px-3 py-2.5 text-right">{formatRate(item.gstRateBp)}</td>}
                    <td className="py-2.5 pl-3 text-right whitespace-nowrap">{formatMoney(item.quantity * item.unitPricePaise)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <dl className="mt-4 ml-auto max-w-72 space-y-1 text-sm tabular-nums break-inside-avoid">
            {bill.discountPaise > 0 && (
              <>
                <Row label="Subtotal" value={formatMoney(bill.subtotalPaise)} />
                <Row label="Discount" value={formatMoney(-bill.discountPaise)} />
              </>
            )}
            {showTax && (
              <>
                <Row label="Value before GST" value={formatMoney(bill.totalPaise - bill.taxPaise)} />
                <Row label="CGST" value={formatMoney(bill.taxPaise / 2)} />
                <Row label="SGST" value={formatMoney(bill.taxPaise / 2)} />
              </>
            )}
            <div className="flex justify-between gap-4 border-t border-line pt-2 text-lg font-semibold">
              <dt>Total</dt><dd>{formatMoney(bill.totalPaise)}</dd>
            </div>
            {!bill.cancelledAt && (
              <>
                <Row label="Paid" value={formatMoney(bill.paidPaise)} />
                {due > 0 && <Row label="Due" value={formatMoney(due)} />}
              </>
            )}
          </dl>
          {plan && progress && <EmiSchedule progress={progress} financedPaise={plan.financedPaise} paidBeforePaise={plan.paidBeforePaise} />}
          <footer className="mt-8 flex flex-wrap justify-between gap-4 text-sm text-muted">
            <p>{settings.billFooter}</p>
            <p>Billed by {bill.madeBy.name}</p>
          </footer>
        </article>

        <div className="space-y-6 print:hidden">
          {!bill.cancelledAt && due > 0 && counterPaise > 0 && <PaymentForm id={bill.id} duePaise={due} suggestedPaise={suggested || counterPaise} />}
          {linkPaise > 0 && (
            <p className="card border-wait bg-wait-soft p-5 text-sm text-wait">
              A payment link for {formatMoney(linkPaise)} is open. If the customer pays at the counter instead, cancel the link.
            </p>
          )}
          {showLinks && (
            <PayLinkCard
              billId={bill.id} links={bill.paymentLinks} ready={payLinksReady()} roomPaise={linkRoom}
              suggestedPaise={Math.min(suggested || counterPaise, linkRoom)} phone={plan?.phone ?? bill.customerPhone}
              customer={bill.customerName} hospital={settings.name} billNumber={number} site={site}
            />
          )}
          {comingPaise > 0 && (
            <p className="card border-wait bg-wait-soft p-5 text-sm text-wait">
              UPI AutoPay is collecting {formatMoney(comingPaise)} ({coming.map((c) => formatDay(dbToDay(c.scheduledOn))).join(", ")}). Do not take this at the counter.
            </p>
          )}
          {plan && progress && (
            <section className="card p-5">
              <h2 className="text-base font-semibold">Instalment plan</h2>
              <p className="mt-1 text-sm text-muted">
                {progress.paidCount} of {progress.rows.length} paid. Made by {plan.madeBy.name} on {dbDayLabel(plan.createdAt)}.
              </p>
              {progress.complete ? (
                <p className="mt-3 rounded-lg bg-brand-soft px-3 py-2 text-sm text-brand-dark">All instalments are paid.</p>
              ) : progress.overduePaise > 0 ? (
                <p className="mt-3 rounded-lg bg-danger-soft px-3 py-2 text-sm text-danger">
                  {formatMoney(progress.overduePaise)} overdue ({progress.overdueCount} {progress.overdueCount === 1 ? "instalment" : "instalments"}).
                </p>
              ) : progress.next && (
                <p className="mt-3 rounded-lg bg-wait-soft px-3 py-2 text-sm text-wait">
                  Next: {formatMoney(progress.next.owingPaise)} on {formatDay(progress.next.dueOn)}.
                </p>
              )}
              {plan.note && <p className="mt-3 text-sm break-words">Note: {plan.note}</p>}
              {plan.phone && !progress.complete && (
                <div className="mt-4">
                  <ReminderLink phone={plan.phone} hospital={settings.name} customer={bill.customerName} billNumber={number} progress={progress} count={progress.rows.length} />
                </div>
              )}
              {isManager(user.role) && !progress.complete && <StopPlanForm planId={plan.id} />}
            </section>
          )}
          {plan && progress && ((autopayReady() && !progress.complete) || plan.mandates.length > 0) && (
            <AutopayCard
              billId={bill.id} planId={plan.id} mandates={plan.mandates} ready={autopayReady()} manager={isManager(user.role)}
              phone={plan.phone} customer={bill.customerName} hospital={settings.name} site={site}
              largestPaise={Math.max(0, ...progress.rows.filter((r) => r.owingPaise > 0).map((r) => r.amountPaise))}
            />
          )}
          {!bill.cancelledAt && due > 0 && !plan && isManager(user.role) && (
            <EmiPlanForm billId={bill.id} duePaise={due} phone={bill.customerPhone} today={day} />
          )}
          {stopped.length > 0 && (
            <section className="card p-5 text-sm">
              <h2 className="text-base font-medium">Stopped instalment plans</h2>
              <ul className="mt-2 space-y-2">
                {stopped.map((p) => (
                  <li key={p.id} className="break-words text-muted">
                    {formatMoney(p.financedPaise)} in {p.instalments.length} months, stopped on {dbDayLabel(p.cancelledAt!)} by {p.cancelledBy?.name}: {p.cancelReason}
                  </li>
                ))}
              </ul>
            </section>
          )}
          {!bill.cancelledAt && due === 0 && bill.totalPaise > 0 && (
            <p className="card flex items-center gap-3 border-brand bg-brand-soft p-5 font-medium text-brand-dark">
              <CircleCheck size={22} aria-hidden className="shrink-0" />Paid in full, {formatMoney(bill.paidPaise)} received.
            </p>
          )}
          <section className="card p-5">
            <h2 className="text-base font-semibold">Payments</h2>
            {bill.payments.length === 0 && <p className="mt-2 text-sm text-muted">Nothing paid yet.</p>}
            <ul className="mt-2 divide-y divide-line">
              {bill.payments.map((payment) => (
                <li key={payment.id} className="py-3 text-sm">
                  <p className="flex justify-between gap-3 text-base font-medium">
                    <span>{payment.kind === "REFUND" ? "Returned" : "Received"}, {METHOD_LABELS[payment.method]}</span>
                    <span className="tabular-nums">{formatMoney(payment.kind === "REFUND" ? -payment.amountPaise : payment.amountPaise)}</span>
                  </p>
                  <p className="break-words text-muted">
                    {dbDayLabel(payment.createdAt)}, {payment.takenBy.name}{payment.reference && `, ref. ${payment.reference}`}
                  </p>
                </li>
              ))}
            </ul>
            {bill.discountReason && <p className="mt-3 border-t border-line pt-3 text-sm break-words">Discount reason: {bill.discountReason}</p>}
          </section>
          {!bill.cancelledAt && isManager(user.role) && <CancelBillForm id={bill.id} paidPaise={bill.paidPaise} />}
        </div>
      </div>
    </>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return <div className="flex justify-between gap-4"><dt className="text-muted">{label}</dt><dd>{value}</dd></div>;
}
