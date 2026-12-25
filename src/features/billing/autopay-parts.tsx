import { MessageCircle, Repeat } from "lucide-react";
import QRCode from "qrcode";
import { CopyLink } from "@/features/consultation/copy-link";
import { whatsappLink } from "@/features/crm/rules";
import type { Prisma } from "@/generated/prisma/client";
import { dbToDay, formatDay } from "@/lib/dates";
import { CheckAutopayButton, StartAutopayForm, StopAutopayForm } from "./autopay-forms";
import { AUTOPAY_MAX_PAISE, chargeLabel, isLiveMandate, mandateLabel } from "./autopay-rules";
import { formatMoney } from "./money";

export type MandateWithCharges = Prisma.AutopayMandateGetPayload<{ include: { charges: { include: { instalment: { select: { number: true } } } } } }>;

const CHARGE_STYLES: Record<string, string> = {
  SUCCESS: "text-brand-dark",
  FAILED: "text-danger",
  CANCELLED: "text-muted",
};

type Props = {
  billId: string;
  planId: string;
  mandates: MandateWithCharges[];
  ready: boolean;
  manager: boolean;
  phone: string | null;
  customer: string;
  hospital: string;
  site: string;
  largestPaise: number;
};

/** UPI AutoPay on the staff bill page: set it up, share the approval link, and follow each debit. */
export async function AutopayCard({ billId, planId, mandates, ready, manager, phone, customer, hospital, site, largestPaise }: Props) {
  const live = mandates.find((m) => isLiveMandate(m.status)) ?? null;
  const last = live ?? mandates[0] ?? null;
  if (!ready && !last) return null;
  const link = live ? `${site}/autopay/${live.code}` : null;
  const waiting = live?.status === "INITIALIZED";
  const qr = waiting && link ? await QRCode.toDataURL(link, { width: 180, margin: 1 }) : null;
  const message = link
    ? `Dear ${customer},\nTo pay your monthly instalments to ${hospital} automatically, please open this link and approve UPI AutoPay in your UPI app:\n${link}\nNo interest is charged. Your bank tells you a day before each debit.`
    : "";
  const charges = mandates.flatMap((m) => m.charges).sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());

  return (
    <section className="card p-5">
      <h2 className="flex items-center gap-2 text-base font-semibold"><Repeat size={18} aria-hidden />UPI AutoPay</h2>
      {last ? (
        <p className="mt-1 text-sm">
          <span className={`font-medium ${live?.status === "ACTIVE" ? "text-brand-dark" : live ? "text-wait" : "text-muted"}`}>{mandateLabel(last.status)}</span>
          {live?.status === "ACTIVE" && `, up to ${formatMoney(live.maxPaise)} a debit`}
          {live?.reference && <span className="block text-muted break-all">Mandate {live.reference}</span>}
        </p>
      ) : (
        <p className="mt-1 text-sm text-muted">Not set up. The customer can pay each instalment from their bank automatically.</p>
      )}
      {last?.problem && <p className="mt-3 rounded-lg bg-danger-soft px-3 py-2 text-sm text-danger">{last.problem}</p>}

      {waiting && link && (
        <div className="mt-4 space-y-3">
          <p className="text-sm text-muted">Ask the customer to scan this, or send them the link. They approve it in their UPI app.</p>
          {qr && (
            // A data URL made on the server; next/image adds nothing here.
            // eslint-disable-next-line @next/next/no-img-element
            <img src={qr} alt="QR code of the AutoPay approval link" width={180} height={180} className="mx-auto rounded-lg border border-line" />
          )}
          <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-1">
            <CopyLink url={link} label="Copy approval link" />
            {phone && (
              <a href={whatsappLink(phone, message)} target="_blank" rel="noreferrer" className="button-quiet">
                <MessageCircle size={16} aria-hidden />Send on WhatsApp
              </a>
            )}
          </div>
        </div>
      )}

      {charges.length > 0 && (
        <ul className="mt-4 divide-y divide-line border-t border-line text-sm">
          {charges.map((charge) => (
            <li key={charge.id} className="py-2">
              <p className="flex justify-between gap-3">
                <span>Instalment {charge.instalment.number}, {formatDay(dbToDay(charge.scheduledOn))}</span>
                <span className="tabular-nums">{formatMoney(charge.amountPaise)}</span>
              </p>
              <p className={`text-xs ${CHARGE_STYLES[charge.status] ?? "text-wait"}`}>
                {chargeLabel(charge.status)}{charge.failureReason && `: ${charge.failureReason}`}
              </p>
            </li>
          ))}
        </ul>
      )}

      {ready && (
        <div className="mt-4 space-y-2">
          {live && <CheckAutopayButton billId={billId} />}
          {live && manager && <StopAutopayForm mandateId={live.id} />}
        </div>
      )}
      {ready && !live && manager && (
        largestPaise > AUTOPAY_MAX_PAISE
          ? <p className="mt-3 text-sm text-muted">AutoPay can take at most {formatMoney(AUTOPAY_MAX_PAISE)} at a time, and an instalment here is {formatMoney(largestPaise)}.</p>
          : phone
            ? <StartAutopayForm planId={planId} again={Boolean(last)} />
            : <p className="mt-3 text-sm text-muted">The plan has no phone number, so AutoPay cannot be set up.</p>
      )}
    </section>
  );
}
