import { CircleCheck } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { PageHeader } from "@/components/page-header";
import { canOpen } from "@/config/modules";
import { CancelBillForm, PaymentForm, PrintButton } from "@/features/billing/bill-actions";
import { BillStatus } from "@/features/billing/bill-list";
import { dbDayLabel } from "@/features/billing/labels";
import { formatMoney, formatRate } from "@/features/billing/money";
import { billScope, getSettings } from "@/features/billing/queries";
import { billNumber, DEPARTMENT_LABELS, isManager, METHOD_LABELS } from "@/features/billing/rules";
import { labNumber } from "@/features/lab/rules";
import { patientNumber } from "@/features/patients/format";
import { formatExpiry } from "@/features/stock/rules";
import { dbToDay } from "@/lib/dates";
import { db } from "@/lib/db";
import { requireModule } from "@/lib/session";

export const metadata: Metadata = { title: "Bill" };

export default async function BillPage({ params }: { params: Promise<{ id: string }> }) {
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

      <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_22rem] print:block">
        <article className="card p-5 sm:p-8 print:border-0 print:p-0 print:text-[10.5pt]">
          <header className="flex flex-wrap justify-between gap-5 border-b-2 border-brand pb-5 print:flex-nowrap">
            <div className="min-w-0">
              <p className="text-2xl font-semibold tracking-tight">{settings.name}</p>
              {settings.address && <p className="text-sm whitespace-pre-line">{settings.address}</p>}
              {settings.phone && <p className="text-sm">Phone: {settings.phone}</p>}
              {bill.gstin && <p className="text-sm">GSTIN: {bill.gstin}</p>}
            </div>
            <div className="sm:text-right print:text-right">
              <p className="text-lg font-medium">{title}</p>
              <p className="text-sm tabular-nums">No. {number}</p>
              <p className="text-sm">{dbDayLabel(bill.createdAt)}</p>
            </div>
          </header>

          {bill.cancelledAt && (
            <p className="mt-5 rounded-md border border-danger bg-danger-soft px-4 py-3 text-danger">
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
          <footer className="mt-8 flex flex-wrap justify-between gap-4 text-sm text-muted">
            <p>{settings.billFooter}</p>
            <p>Billed by {bill.madeBy.name}</p>
          </footer>
        </article>

        <div className="space-y-6 print:hidden">
          {!bill.cancelledAt && due > 0 && <PaymentForm id={bill.id} duePaise={due} />}
          {!bill.cancelledAt && due === 0 && bill.totalPaise > 0 && (
            <p className="card flex items-center gap-3 border-brand bg-brand-soft p-5 font-medium text-brand-dark">
              <CircleCheck size={22} aria-hidden className="shrink-0" />Paid in full, {formatMoney(bill.paidPaise)} received.
            </p>
          )}
          <section className="card p-5">
            <h2 className="text-lg font-medium">Payments</h2>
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
