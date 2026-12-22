import { COUPON_STATUS_LABELS, type CouponStatus } from "./coupon-check";

const TONES: Record<CouponStatus, string> = {
  ACTIVE: "bg-brand-soft text-brand-dark",
  NOT_STARTED: "bg-info-soft text-info",
  ENDED: "bg-neutral-soft text-muted",
  USED_UP: "bg-wait-soft text-wait",
  OFF: "bg-neutral-soft text-muted",
};

export function CouponBadge({ status }: { status: CouponStatus }) {
  return <span className={`inline-block rounded px-2 py-0.5 text-xs font-medium whitespace-nowrap ${TONES[status]}`}>{COUPON_STATUS_LABELS[status]}</span>;
}
