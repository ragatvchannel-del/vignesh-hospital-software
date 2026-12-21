// The numbers the public policy pages promise. Change them here and every page follows.

/** Shown as "Last updated" on each policy page. */
export const POLICY_UPDATED = "21 December 2026";

/** A patient who cancels at least this many hours before the session starts gets a full refund. */
export const CANCEL_HOURS_BEFORE: number = 2;

/** Working days the hospital takes to start a refund once it is approved. */
export const REFUND_START_DAYS = 3;

/** What banks usually take after that, as told to patients. */
export const REFUND_BANK_DAYS = "5 to 7 working days";

export const POLICY_LINKS = [
  { href: "/terms", label: "Terms & Conditions" },
  { href: "/privacy", label: "Privacy Policy" },
  { href: "/refund-policy", label: "Refund & Cancellation" },
  { href: "/contact", label: "Contact us" },
] as const;
