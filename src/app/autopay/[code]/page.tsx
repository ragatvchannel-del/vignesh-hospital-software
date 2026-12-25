import { CheckCircle2, Clock } from "lucide-react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Mark } from "@/components/mark";
import { ThemeToggle } from "@/components/theme-toggle";
import { syncMandate } from "@/features/billing/autopay";
import { ApproveAutopayButton, RefreshSoon } from "@/features/billing/autopay-forms";
import { isLiveMandate } from "@/features/billing/autopay-rules";
import { planProgress } from "@/features/billing/emi";
import { formatMoney } from "@/features/billing/money";
import { getSettings } from "@/features/billing/queries";
import { billNumber } from "@/features/billing/rules";
import { gatewayMode } from "@/features/consultation/cashfree";
import { PublicFooter } from "@/features/legal/parts";
import { dbToDay, formatDay, today } from "@/lib/dates";
import { db } from "@/lib/db";

export const metadata: Metadata = { title: "UPI AutoPay", robots: { index: false, follow: false } };

type Props = { params: Promise<{ code: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> };

const find = (code: string) =>
  db.autopayMandate.findUnique({
    where: { code },
    include: {
      plan: {
        include: {
          instalments: { orderBy: { number: "asc" } },
          bill: { select: { financialYear: true, serial: true, customerName: true, paidPaise: true } },
        },
      },
    },
  });

export default async function AutopayApprovalPage({ params, searchParams }: Props) {
  const { code } = await params;
  if (!/^[\w-]{20,40}$/.test(code)) notFound();
  const query = await searchParams;
  const back = query.back === "1";
  // Coming back from Cashfree, the bank may take a little while; keep looking for about a minute.
  const tries = Math.min(Number(query.n) || 0, 15);
  let mandate = await find(code);
  if (!mandate) notFound();
  // Opening the page, or coming back from Cashfree: ask Cashfree how the approval went.
  if (isLiveMandate(mandate.status) && mandate.status !== "ACTIVE") {
    await syncMandate(mandate.id).catch(() => {});
    mandate = (await find(code)) ?? mandate;
  }
  const settings = await getSettings();
  const { plan } = mandate;
  const day = today();
  const progress = planProgress(plan, plan.bill.paidPaise, plan.instalments.map((row) => ({ ...row, dueOn: dbToDay(row.dueOn) })), day);
  const open = progress.rows.filter((row) => row.owingPaise > 0);
  const firstName = plan.bill.customerName.split(/\s+/)[0];
  const status = mandate.status;

  return (
    <div className="min-h-dvh bg-canvas px-4 pt-3 pb-8 sm:pb-12">
      <ThemeToggle className="mb-2 ml-auto" />
      <main className="mx-auto max-w-lg space-y-6">
        <div className="flex items-center gap-3">
          <Mark />
          <div>
            <p className="text-lg font-semibold">{settings.name}</p>
            <p className="text-sm text-muted">Bill {billNumber(plan.bill)}</p>
          </div>
        </div>

        <section className="card space-y-5 p-6">
          <div>
            <h1 className="text-xl font-semibold">UPI AutoPay for your instalments</h1>
            <p className="mt-1 text-sm text-muted">
              Hello {firstName}. Approve once, and each instalment is paid from your bank on its due date. No interest is charged.
              Your bank tells you a day before every debit, and you can cancel AutoPay from your UPI app at any time.
            </p>
          </div>

          {status === "ACTIVE" ? (
            <p className="flex items-start gap-2 rounded-lg bg-brand-soft px-3 py-2.5 text-sm text-brand-dark">
              <CheckCircle2 size={18} aria-hidden className="mt-0.5 shrink-0" />
              <span>AutoPay is on. {open[0] ? `The next debit is ${formatMoney(open[0].owingPaise)} on ${formatDay(open[0].dueOn)}.` : "All instalments are paid."}</span>
            </p>
          ) : status === "BANK_APPROVAL_PENDING" ? (
            <p className="flex items-start gap-2 rounded-lg bg-wait-soft px-3 py-2.5 text-sm text-wait">
              <Clock size={18} aria-hidden className="mt-0.5 shrink-0" />Your bank is approving it. This page will show when it is on.
              {tries < 15 && <RefreshSoon href={`/autopay/${code}?back=1&n=${tries + 1}`} />}
            </p>
          ) : status === "INITIALIZED" && back && tries < 15 && !progress.complete ? (
            <p className="flex items-start gap-2 rounded-lg bg-wait-soft px-3 py-2.5 text-sm text-wait">
              <Clock size={18} aria-hidden className="mt-0.5 shrink-0" />Checking with your bank. This page updates by itself.
              <RefreshSoon href={`/autopay/${code}?back=1&n=${tries + 1}`} />
            </p>
          ) : status === "INITIALIZED" && !progress.complete ? (
            <>
              {back && <p className="rounded-lg bg-wait-soft px-3 py-2 text-sm text-wait">AutoPay is not approved yet. You can try again.</p>}
              <ApproveAutopayButton sessionId={mandate.sessionId} mode={gatewayMode()} maxLabel={formatMoney(mandate.maxPaise)} />
            </>
          ) : (
            <p className="rounded-lg bg-neutral-soft px-3 py-2.5 text-sm">
              {progress.complete ? "All instalments are paid. Thank you." : "This AutoPay link is no longer active. Please contact the hospital for a new one, or pay at the counter."}
            </p>
          )}

          {open.length > 0 && (
            <div>
              <h2 className="text-sm font-medium">Instalments still to pay</h2>
              <ul className="mt-2 divide-y divide-line rounded-lg border border-line text-sm tabular-nums">
                {open.map((row) => (
                  <li key={row.number} className="flex justify-between gap-3 px-3 py-2">
                    <span>{row.number}. {formatDay(row.dueOn)}</span>
                    <span>{formatMoney(row.owingPaise)}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </section>
        <PublicFooter />
      </main>
    </div>
  );
}
