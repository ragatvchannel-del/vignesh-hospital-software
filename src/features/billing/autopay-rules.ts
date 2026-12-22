// UPI AutoPay for instalment plans. Shared by staff pages, the customer's page and the server.

/** Until Cashfree turns on extra checks for the account, one AutoPay debit can be at most ₹15,000. */
export const AUTOPAY_MAX_PAISE = 15_000_00;
/** A debit is asked for this many days before its instalment is due; the bank tells the customer a day before. */
export const CHARGE_AHEAD_DAYS = 3;
/** After this many failed debits for one instalment, it is left for the counter. */
export const MAX_TRIES = 3;

/** Cashfree's statuses for a mandate that has not ended. */
export const LIVE_STATUSES = ["INITIALIZED", "BANK_APPROVAL_PENDING", "ACTIVE", "ON_HOLD", "PAUSED", "CUSTOMER_PAUSED"];
/** Debits that are on their way and may still take money. */
export const OPEN_CHARGE_STATUSES = ["INITIALIZED", "PENDING"];

export const isLiveMandate = (status: string) => LIVE_STATUSES.includes(status);

export const MANDATE_LABELS: Record<string, string> = {
  INITIALIZED: "Waiting for the customer to approve",
  BANK_APPROVAL_PENDING: "Waiting for the bank to approve",
  ACTIVE: "On",
  ON_HOLD: "On hold after a failed debit",
  PAUSED: "Paused",
  CUSTOMER_PAUSED: "Paused by the customer",
  COMPLETED: "Finished",
  CANCELLED: "Stopped",
  CUSTOMER_CANCELLED: "Cancelled by the customer",
  EXPIRED: "Expired",
  LINK_EXPIRED: "The approval link expired",
  CARD_EXPIRED: "Expired",
  AUTH_FAILED: "The customer's approval did not go through",
};
export const mandateLabel = (status: string) => MANDATE_LABELS[status] ?? status;

export const CHARGE_LABELS: Record<string, string> = {
  INITIALIZED: "Asked",
  PENDING: "Being debited",
  SUCCESS: "Received",
  FAILED: "Failed",
  CANCELLED: "Cancelled",
};
export const chargeLabel = (status: string) => CHARGE_LABELS[status] ?? status;
