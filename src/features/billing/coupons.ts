import type { CouponKind, Department } from "@/generated/prisma/enums";
import { formatMoney } from "./money";
import { DEPARTMENT_LABELS } from "./rules";

/** What the bill form needs to work out a coupon's discount as items change. */
export type CouponRule = {
  code: string;
  title: string;
  kind: CouponKind;
  value: number;
  maxDiscountPaise: number | null;
  minBillPaise: number;
};

/** Codes are typed by customers, so they are short, upper case and without spaces. */
export const normalizeCode = (text: string) => text.trim().toUpperCase().replace(/\s+/g, "");
export const isCode = (code: string) => /^[A-Z0-9][A-Z0-9-]{2,19}$/.test(code);

/** The discount on a bill of this subtotal, or why there is none. */
export function couponDiscount(rule: CouponRule, subtotalPaise: number): { discountPaise: number; problem?: string } {
  if (subtotalPaise < rule.minBillPaise) {
    return { discountPaise: 0, problem: `Add ${formatMoney(rule.minBillPaise - subtotalPaise)} more to use ${rule.code}. It needs a bill of ${formatMoney(rule.minBillPaise)} or more.` };
  }
  const raw = rule.kind === "PERCENT" ? Math.floor((subtotalPaise * rule.value) / 10_000) : rule.value;
  const capped = rule.maxDiscountPaise === null ? raw : Math.min(raw, rule.maxDiscountPaise);
  return { discountPaise: Math.min(capped, subtotalPaise) };
}

/** "10% off, up to ₹200, on bills of ₹500 or more". */
export function offerText(rule: Pick<CouponRule, "kind" | "value" | "maxDiscountPaise" | "minBillPaise">) {
  const parts = [rule.kind === "PERCENT" ? `${rule.value / 100}% off` : `${formatMoney(rule.value)} off`];
  if (rule.kind === "PERCENT" && rule.maxDiscountPaise !== null) parts.push(`up to ${formatMoney(rule.maxDiscountPaise)}`);
  if (rule.minBillPaise > 0) parts.push(`on bills of ${formatMoney(rule.minBillPaise)} or more`);
  return parts.join(", ");
}

export const departmentsText = (departments: Department[]) =>
  departments.length === 0 ? "No department" : departments.map((department) => DEPARTMENT_LABELS[department]).join(", ");

/** The message staff send a customer on WhatsApp. */
export function couponMessage(
  coupon: CouponRule & { departments: Department[]; endsOn: string | null },
  hospital: string,
  formatDay: (day: string) => string,
) {
  const until = coupon.endsOn ? ` Valid till ${formatDay(coupon.endsOn)}.` : "";
  return `${coupon.title} at ${hospital}: use coupon code ${coupon.code} for ${offerText(coupon)} on ${departmentsText(coupon.departments).toLowerCase()} bills.${until} Show this code at the counter.`;
}
