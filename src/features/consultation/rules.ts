import { CRM_USERNAME } from "@/features/crm/rules";
import type { BookingPayBy, OnlineBookingStatus, Role, VisitFeeStatus } from "@/generated/prisma/enums";

/** Who confirms UPI payments and changes online booking settings. */
export const DESK_ROLES: Role[] = ["ADMIN", "RECEPTION"];
export const SETTINGS_ROLES: Role[] = ["ADMIN"];
/** The disabled account automatic online confirmations are recorded under. Hidden from the Staff page. */
export const SYSTEM_USERNAME = "online-booking";
/** Records UPI AutoPay debits. Like the one above, it can never sign in. */
export const AUTOPAY_USERNAME = "upi-autopay";
/** Records money paid through a bill payment link. It can never sign in either. */
export const PAYLINK_USERNAME = "payment-link";
/** The software's own accounts, kept off the staff list. */
export const SYSTEM_USERNAMES = [SYSTEM_USERNAME, AUTOPAY_USERNAME, PAYLINK_USERNAME, CRM_USERNAME];

/** How far ahead patients can book online. */
export const BOOK_DAYS_AHEAD = 14;
/** How many days ahead online times can be opened. */
export const OPEN_DAYS_AHEAD = 28;
/** Online times starting before 1 pm are the morning session, later ones the evening. */
export const EVENING_FROM = 13 * 60;
/** Patients can enter the call from this long before the doctor's time until this long after it. */
export const JOIN_EARLY_MINUTES = 15;
export const JOIN_LATE_MINUTES = 60;
/** Unpaid bookings stop holding anything after this long. */
export const UNPAID_HOURS = 24;
/** At most this many unpaid bookings per phone number at once, to stop misuse. */
export const MAX_UNPAID_PER_PHONE = 3;

export const STATUS_LABELS: Record<OnlineBookingStatus, string> = {
  AWAITING_PAYMENT: "Waiting for payment",
  CHECKING_PAYMENT: "Payment to check",
  CONFIRMED: "Confirmed",
  CANCELLED: "Cancelled",
};
export const STATUS_STYLES: Record<OnlineBookingStatus, string> = {
  AWAITING_PAYMENT: "bg-neutral-soft text-ink",
  CHECKING_PAYMENT: "bg-wait-soft text-wait",
  CONFIRMED: "bg-brand-soft text-brand-dark",
  CANCELLED: "bg-danger-soft text-danger",
};
export const PAY_BY_LABELS: Record<BookingPayBy, string> = { GATEWAY: "Online payment", UPI: "UPI", FREE: "No fee" };

/** A booking's short reference for phone calls, from its secret code. */
export const bookingRef = (code: string) => `OB-${code.slice(0, 6).toUpperCase()}`;

/** UPI transaction ids (UTR) are 12 digits. */
export const isUtr = (value: string) => /^\d{12}$/.test(value);

/** Opens any UPI app with the payee, amount and note filled in. */
export function upiLink({ upiId, upiName, paise, note }: { upiId: string; upiName: string; paise: number; note: string }) {
  const query = new URLSearchParams({ pa: upiId, pn: upiName, am: (paise / 100).toFixed(2), cu: "INR", tn: note });
  return `upi://pay?${query.toString()}`;
}

/** The UPI ID inside a "upi://pay?pa=..." link, or null when it is not one. */
export function upiIdOfLink(link: string) {
  if (!/^upi:\/\/pay\?/i.test(link)) return null;
  const pa = new URLSearchParams(link.slice(link.indexOf("?") + 1)).get("pa");
  return pa && isUpiId(pa) ? pa : null;
}

type UpiSettings = { name: string; upiId: string | null; upiName: string | null; upiQrLink: string | null };

/**
 * How a patient pays the hospital by UPI. With the hospital's own QR link
 * set, the QR is that exact link and the patient types the amount; otherwise
 * the amount and reference are filled in for them. Null when no UPI is set.
 */
export function upiPayment(settings: UpiSettings, paise: number, note: string) {
  if (settings.upiQrLink) {
    const upiId = upiIdOfLink(settings.upiQrLink);
    if (upiId) return { href: settings.upiQrLink, upiId, typeAmount: true };
  }
  if (!settings.upiId) return null;
  return {
    href: upiLink({ upiId: settings.upiId, upiName: settings.upiName || settings.name, paise, note }),
    upiId: settings.upiId,
    typeAmount: false,
  };
}

/** "kumar@okaxis": a name, @, then the bank handle. */
export const isUpiId = (value: string) => /^[a-zA-Z0-9._-]{2,256}@[a-zA-Z][a-zA-Z0-9.-]{1,63}$/.test(value);

export type RxItem = { medicine: string; dose: string; timing: string; days: string; note: string };
export const TIMING_OPTIONS = ["After food", "Before food", "With food", "At bedtime", "Empty stomach", "When needed"];
export const DOSE_SUGGESTIONS = ["1-0-1", "1-1-1", "1-0-0", "0-0-1", "0-1-0", "1-1-1-1", "SOS"];

/** An online visit with this fee status cannot be joined by the patient yet. */
export const feeBlocksJoin = (status: VisitFeeStatus | null) => status === "UNPAID" || status === "CHECKING";

export const FEE_LABELS: Record<VisitFeeStatus, string> = {
  UNPAID: "Fee not paid",
  CHECKING: "Fee to check",
  PAID: "Fee paid",
  WAIVED: "No fee",
};
export const FEE_STYLES: Record<VisitFeeStatus, string> = {
  UNPAID: "bg-danger-soft text-danger",
  CHECKING: "bg-wait-soft text-wait",
  PAID: "bg-brand-soft text-brand-dark",
  WAIVED: "bg-neutral-soft text-muted",
};
