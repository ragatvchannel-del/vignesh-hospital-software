import { ThemeToggle } from "@/components/theme-toggle";
import { CheckCircle2, Clock } from "lucide-react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Mark } from "@/components/mark";
import { RefreshSoon } from "@/features/billing/autopay-forms";
import { dbDayLabel } from "@/features/billing/labels";
import { formatMoney } from "@/features/billing/money";
import { PayLinkButton } from "@/features/billing/pay-link-forms";
import { EMI_FROM_PAISE } from "@/features/billing/pay-link-rules";
import { lastAttempt, settleLink } from "@/features/billing/pay-links";
import { getSettings } from "@/features/billing/queries";
import { billNumber } from "@/features/billing/rules";
import { gatewayMode } from "@/features/consultation/cashfree";
import { PublicFooter } from "@/features/legal/parts";
import { db } from "@/lib/db";

export const metadata: Metadata = { title: "Pay your bill", robots: { index: false, follow: false } };

type Props = { params: Promise<{ code: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> };

const find = (code: string) =>
  db.paymentLink.findUnique({
    where: { code },
    include: {
      bill: {
        select: {
          financialYear: true, serial: true, customerName: true, totalPaise: true, paidPaise: true, cancelledAt: true,
          items: { orderBy: { position: "asc" }, select: { id: true, name: true, quantity: true } },
        },
      },
    },
  });

export default async function PayLinkPage({ params, searchParams }: Props) {
  const { code } = await params;
  if (!/^[\w-]{20,40}$/.test(code)) notFound();
  const query = await searchParams;
  const back = query.back === "1";
  // Coming back from Cashfree, a payment can take a little while to settle; keep looking for about a minute.
  const tries = Math.min(Number(query.n) || 0, 15);
  let link = await find(code);
  if (!link) notFound();
  if (link.status !== "PAID") {
    await settleLink(link.id).catch(() => {});
    link = (await find(code)) ?? link;
  }
  const settings = await getSettings();
  const { bill } = link;
  const firstName = bill.customerName.split(/\s+/)[0];
  const usable = link.status === "ACTIVE" && link.expiresAt > new Date() && !bill.cancelledAt;
  // Back from Cashfree and not paid: a failed or abandoned try can be retried at once; otherwise keep checking.
  const attempt = usable && back ? await lastAttempt(link.orderId).catch(() => null) : null;
  const failed = attempt !== null && attempt !== "PENDING" && attempt !== "SUCCESS";

  return (
    <div className="min-h-dvh bg-canvas px-4 pt-3 pb-8 sm:pb-12">
      <ThemeToggle className="mb-2 ml-auto" />
      <main className="mx-auto max-w-lg space-y-6">
        <div className="flex items-center gap-3">
          <Mark />
          <div>
            <p className="text-lg font-semibold">{settings.name}</p>
            <p className="text-sm text-muted">Bill {billNumber(bill)}</p>
          </div>
        </div>

        <section className="card space-y-5 p-6">
          <div>
            <h1 className="text-xl font-semibold">{link.status === "PAID" ? `${formatMoney(link.amountPaise)} paid` : `Pay ${formatMoney(link.amountPaise)}`}</h1>
            <p className="mt-1 text-sm text-muted">Hello {firstName}. This is a secure payment page for your bill at {settings.name}.</p>
          </div>

          {link.status === "PAID" ? (
            <p className="flex items-start gap-2 rounded-lg bg-brand-soft px-3 py-2.5 text-sm text-brand-dark">
              <CheckCircle2 size={18} aria-hidden className="mt-0.5 shrink-0" />
              <span>Payment received{link.paidWith && ` (${link.paidWith})`}. Thank you.</span>
            </p>
          ) : usable && back && !failed && tries < 15 ? (
            <p className="flex items-start gap-2 rounded-lg bg-wait-soft px-3 py-2.5 text-sm text-wait">
              <Clock size={18} aria-hidden className="mt-0.5 shrink-0" />
              <span>Checking your payment. This page updates by itself. If you did not finish paying, you can try again below in a moment.</span>
              <RefreshSoon href={`/pay/${code}?back=1&n=${tries + 1}`} />
            </p>
          ) : usable ? (
            <>
              {back && <p className="rounded-lg bg-wait-soft px-3 py-2 text-sm text-wait">The payment did not go through. You can try again.</p>}
              <PayLinkButton sessionId={link.sessionId} mode={gatewayMode()} amountLabel={formatMoney(link.amountPaise)} />
              <ul className="space-y-1 text-xs text-muted">
                <li>Pay by credit or debit card, UPI or net banking on Cashfree&apos;s secure page.</li>
                <li>
                  {link.amountPaise >= EMI_FROM_PAISE
                    ? "To pay in monthly instalments, choose EMI and your bank card. Your bank sets the months and any interest."
                    : `Card EMI is usually offered by banks only from ${formatMoney(EMI_FROM_PAISE)}.`}
                </li>
                <li>This link is open until {dbDayLabel(link.expiresAt)}.</li>
              </ul>
            </>
          ) : (
            <p className="rounded-lg bg-neutral-soft px-3 py-2.5 text-sm">
              This payment link is no longer active. Please contact the hospital for a new one, or pay at the counter.
            </p>
          )}

          <div>
            <h2 className="text-sm font-medium">Your bill</h2>
            <ul className="mt-2 divide-y divide-line rounded-lg border border-line text-sm">
              {bill.items.map((item) => (
                <li key={item.id} className="flex justify-between gap-3 px-3 py-2">
                  <span className="min-w-0 break-words">{item.name}</span>
                  <span className="shrink-0 tabular-nums text-muted">× {item.quantity}</span>
                </li>
              ))}
              <li className="flex justify-between gap-3 px-3 py-2 font-medium tabular-nums">
                <span>Bill total</span><span>{formatMoney(bill.totalPaise)}</span>
              </li>
              {bill.paidPaise > 0 && (
                <li className="flex justify-between gap-3 px-3 py-2 tabular-nums text-muted">
                  <span>Paid so far</span><span>{formatMoney(bill.paidPaise)}</span>
                </li>
              )}
            </ul>
          </div>
        </section>
        <PublicFooter />
      </main>
    </div>
  );
}
