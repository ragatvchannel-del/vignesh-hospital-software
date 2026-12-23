import QRCode from "qrcode";
import type { ReactNode } from "react";

type Props = {
  payment: { href: string; upiId: string; typeAmount: boolean };
  amountLabel: string;
  /** The form where the patient sends the UPI reference (UTR). */
  children: ReactNode;
};

/** Pay the hospital by UPI: QR, UPI ID, open-app button, then the UTR form. */
export async function UpiPayBox({ payment, amountLabel, children }: Props) {
  const qr = await QRCode.toDataURL(payment.href, { width: 220, margin: 1 });
  return (
    <div className="space-y-4 rounded-md border border-line p-4">
      <div className="text-center">
        <p className="font-medium">Pay {amountLabel} by UPI</p>
        <p className="text-xs text-muted">Scan the QR code or tap below to open your UPI app</p>
        {payment.typeAmount && (
          <p className="mx-auto mt-3 max-w-xs rounded-md bg-wait-soft px-3 py-2 text-sm text-wait">
            Your UPI app will ask for the amount. Enter exactly <strong className="text-base">{amountLabel}</strong>.
          </p>
        )}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={qr} alt={`UPI QR code to pay ${amountLabel}`} width={220} height={220} className="mx-auto my-3 rounded border border-line bg-white p-1" />
        <p className="text-xs text-muted">UPI ID: <strong>{payment.upiId}</strong></p>
        <a href={payment.href} className="button-quiet mt-3 w-full">Open UPI app</a>
      </div>
      <div className="border-t border-line pt-4">{children}</div>
    </div>
  );
}
