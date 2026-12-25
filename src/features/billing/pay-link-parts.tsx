import { CreditCard, MessageCircle } from "lucide-react";
import QRCode from "qrcode";
import { CopyLink } from "@/features/consultation/copy-link";
import { whatsappLink } from "@/features/crm/rules";
import type { PaymentLink } from "@/generated/prisma/client";
import { dbDayLabel } from "./labels";
import { formatMoney } from "./money";
import { CancelPayLinkForm, CheckPayLinksButton, MakePayLinkForm } from "./pay-link-forms";
import { EMI_FROM_PAISE, isOpenLink, linkLabel, MIN_LINK_PAISE } from "./pay-link-rules";

const STYLES: Record<string, string> = { PAID: "text-brand-dark", ACTIVE: "text-wait", TERMINATION_REQUESTED: "text-wait" };

type Props = {
  billId: string;
  links: PaymentLink[];
  ready: boolean;
  roomPaise: number;
  suggestedPaise: number;
  phone: string | null;
  customer: string;
  hospital: string;
  billNumber: string;
  site: string;
};

/** Card EMI and other online payment on the staff bill page: make a link, share it, and see when it is paid. */
export async function PayLinkCard({ billId, links, ready, roomPaise, suggestedPaise, phone, customer, hospital, billNumber, site }: Props) {
  if (!ready && links.length === 0) return null;
  const open = links.filter((l) => isOpenLink(l.status));
  const latest = open.find((l) => l.status === "ACTIVE") ?? null;
  const url = latest ? `${site}/pay/${latest.code}` : null;
  const qr = url ? await QRCode.toDataURL(url, { width: 180, margin: 1 }) : null;
  const message = latest && url
    ? `Dear ${customer},\nPlease pay ${formatMoney(latest.amountPaise)} for bill ${billNumber} at ${hospital} on this secure page:\n${url}\nYou can pay by card, card EMI (monthly instalments from your bank), UPI or net banking. The link is open until ${dbDayLabel(latest.expiresAt)}.`
    : "";
  const canMake = ready && roomPaise >= MIN_LINK_PAISE;

  return (
    <section className="card p-5">
      <h2 className="flex items-center gap-2 text-base font-semibold"><CreditCard size={18} aria-hidden />Card EMI and online payment</h2>
      <p className="mt-1 text-sm text-muted">
        Send the customer a secure Cashfree page. They pay by card, card EMI, UPI or net banking. With card EMI their bank pays the hospital in full and collects monthly from them.
      </p>

      {latest && url && (
        <div className="mt-4 space-y-3">
          <p className="text-sm">
            <span className="font-medium text-wait">{linkLabel(latest.status)}</span>: {formatMoney(latest.amountPaise)}, open until {dbDayLabel(latest.expiresAt)}.
            {latest.amountPaise < EMI_FROM_PAISE && <span className="block text-muted">Banks usually offer EMI only from about {formatMoney(EMI_FROM_PAISE)}.</span>}
          </p>
          {qr && (
            // A data URL made on the server; next/image adds nothing here.
            // eslint-disable-next-line @next/next/no-img-element
            <img src={qr} alt="QR code of the payment link" width={180} height={180} className="mx-auto rounded-lg border border-line" />
          )}
          <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-1">
            <CopyLink url={url} label="Copy payment link" />
            {phone && (
              <a href={whatsappLink(phone, message)} target="_blank" rel="noreferrer" className="button-quiet">
                <MessageCircle size={16} aria-hidden />Send on WhatsApp
              </a>
            )}
          </div>
        </div>
      )}

      {links.filter((l) => l.problem).map((l) => (
        <p key={l.id} className="mt-3 rounded-lg bg-danger-soft px-3 py-2 text-sm text-danger">{l.problem}</p>
      ))}

      {links.length > 0 && (
        <ul className="mt-4 divide-y divide-line border-t border-line text-sm">
          {links.map((link) => (
            <li key={link.id} className="py-2">
              <p className="flex justify-between gap-3">
                <span>Link of {dbDayLabel(link.createdAt)}</span>
                <span className="tabular-nums">{formatMoney(link.amountPaise)}</span>
              </p>
              <p className={`text-xs ${STYLES[link.status] ?? "text-muted"}`}>
                {linkLabel(link.status)}{link.paidWith && `, ${link.paidWith}`}
              </p>
            </li>
          ))}
        </ul>
      )}

      {ready && open.length > 0 && (
        <div className="mt-4 space-y-2">
          <CheckPayLinksButton billId={billId} />
          {open.filter((l) => l.status === "ACTIVE").map((l) => <CancelPayLinkForm key={l.id} linkId={l.id} />)}
        </div>
      )}
      {canMake && <MakePayLinkForm billId={billId} roomPaise={roomPaise} suggestedPaise={suggestedPaise} phone={phone} />}
    </section>
  );
}
