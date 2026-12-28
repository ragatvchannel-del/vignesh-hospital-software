/** How long a payment link stays open. */
export const LINK_DAYS = 7;
/** Cashfree does not take less than this in one order. */
export const MIN_LINK_PAISE = 100;
/** Banks usually offer card EMI from about this amount; below it the customer sees no EMI option. */
export const EMI_FROM_PAISE = 250000;

/** Links the customer may still pay. TERMINATION_REQUESTED can still turn into a payment. */
export const OPEN_LINK_STATUSES = ["ACTIVE", "TERMINATION_REQUESTED"];
export const isOpenLink = (status: string) => OPEN_LINK_STATUSES.includes(status);

const LINK_LABELS: Record<string, string> = {
  ACTIVE: "Waiting for the customer",
  TERMINATION_REQUESTED: "Being cancelled; a payment was under way, so wait for Cashfree",
  PAID: "Paid",
  EXPIRED: "Expired, not paid",
  TERMINATED: "Cancelled",
};
export const linkLabel = (status: string) => LINK_LABELS[status] ?? status;

/** Cashfree's payment_group, in words for the bill. */
const GROUP_LABELS: Record<string, string> = {
  credit_card_emi: "Credit card EMI",
  debit_card_emi: "Debit card EMI",
  cardless_emi: "Cardless EMI",
  pay_later: "Pay later",
  credit_card: "Credit card",
  debit_card: "Debit card",
  prepaid_card: "Prepaid card",
  upi: "UPI",
  upi_credit_card: "UPI (credit card)",
  net_banking: "Net banking",
  wallet: "Wallet",
};
export function paidWithLabel(group: string | null | undefined) {
  if (!group) return "Online";
  return GROUP_LABELS[group] ?? group.replace(/_/g, " ").replace(/^./, (c) => c.toUpperCase());
}

/** Cashfree approved the account for consultation fees only, so no other bill may be paid through it. */
export const linkAllowed = (department: string) => department === "CONSULTATION";
