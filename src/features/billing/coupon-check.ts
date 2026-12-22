import "server-only";
import type { Coupon, Prisma } from "@/generated/prisma/client";
import type { Department } from "@/generated/prisma/enums";
import { dbToDay, formatDay, today } from "@/lib/dates";
import { db } from "@/lib/db";
import { normalizeCode } from "./coupons";
import { DEPARTMENT_LABELS } from "./rules";

type Client = Prisma.TransactionClient | typeof db;
type Customer = { patientId: string | null; phone: string | null };

/** Bills that used the coupon. Cancelled bills give their use back. */
export const usesOf = (client: Client, couponId: string, customer?: Customer) =>
  client.bill.count({
    where: {
      couponId,
      cancelledAt: null,
      ...(customer && {
        OR: [
          ...(customer.patientId ? [{ patientId: customer.patientId }] : []),
          ...(customer.phone ? [{ customerPhone: customer.phone }] : []),
        ],
      }),
    },
  });

/**
 * Whether this customer can use the code on a bill for this department today.
 * Run again inside the bill's transaction, after locking the coupon, so the
 * last use cannot be taken twice.
 */
export async function usableCoupon(
  client: Client,
  input: { code: string; department: Department } & Customer,
): Promise<{ coupon: Coupon } | { error: string }> {
  const code = normalizeCode(input.code);
  const coupon = await client.coupon.findUnique({ where: { code } });
  if (!coupon) return { error: `There is no coupon ${code}. Check the spelling.` };
  if (!coupon.active) return { error: `Coupon ${code} is switched off.` };
  const day = today();
  const starts = dbToDay(coupon.startsOn);
  if (starts > day) return { error: `Coupon ${code} can be used from ${formatDay(starts)}.` };
  if (coupon.endsOn && dbToDay(coupon.endsOn) < day) return { error: `Coupon ${code} ended on ${formatDay(dbToDay(coupon.endsOn))}.` };
  if (!coupon.departments.includes(input.department)) {
    return { error: `Coupon ${code} is not for ${DEPARTMENT_LABELS[input.department].toLowerCase()} bills.` };
  }
  if (coupon.phone && coupon.phone !== input.phone) return { error: `Coupon ${code} belongs to another customer.` };
  if (coupon.maxUses !== null && (await usesOf(client, coupon.id)) >= coupon.maxUses) {
    return { error: `Coupon ${code} has been used up.` };
  }
  if (coupon.usesPerCustomer !== null) {
    if (!input.patientId && !input.phone) return { error: `Enter the customer's phone number to use coupon ${code}.` };
    if ((await usesOf(client, coupon.id, input)) >= coupon.usesPerCustomer) {
      return { error: `This customer has already used coupon ${code}${coupon.usesPerCustomer > 1 ? ` ${coupon.usesPerCustomer} times` : ""}.` };
    }
  }
  return { coupon };
}

export type CouponStatus = "ACTIVE" | "NOT_STARTED" | "ENDED" | "USED_UP" | "OFF";
export const COUPON_STATUS_LABELS: Record<CouponStatus, string> = {
  ACTIVE: "Active", NOT_STARTED: "Not started", ENDED: "Ended", USED_UP: "Used up", OFF: "Switched off",
};

export function couponStatus(coupon: Pick<Coupon, "active" | "startsOn" | "endsOn" | "maxUses">, uses: number): CouponStatus {
  const day = today();
  if (!coupon.active) return "OFF";
  if (coupon.endsOn && dbToDay(coupon.endsOn) < day) return "ENDED";
  if (coupon.maxUses !== null && uses >= coupon.maxUses) return "USED_UP";
  if (dbToDay(coupon.startsOn) > day) return "NOT_STARTED";
  return "ACTIVE";
}

/** Every coupon with how often it was used and how much it gave away. */
export async function listCoupons() {
  const [coupons, usage] = await Promise.all([
    db.coupon.findMany({ orderBy: [{ active: "desc" }, { createdAt: "desc" }] }),
    db.bill.groupBy({ by: ["couponId"], where: { couponId: { not: null }, cancelledAt: null }, _count: true, _sum: { discountPaise: true } }),
  ]);
  return coupons.map((coupon) => {
    const used = usage.find((row) => row.couponId === coupon.id);
    const uses = used?._count ?? 0;
    return { ...coupon, uses, givenPaise: used?._sum.discountPaise ?? 0, status: couponStatus(coupon, uses) };
  });
}
