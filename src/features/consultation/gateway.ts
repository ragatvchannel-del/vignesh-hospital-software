import "server-only";
import { after } from "next/server";
import { db } from "@/lib/db";
import { siteUrl } from "@/lib/site";
import { sendHospitalAlert } from "./booking-email";
import { gatewayReady, getOrder } from "./cashfree";
import { confirmBooking } from "./confirm";

/** The order id of one payment attempt. It carries the booking, so news about an older attempt still finds it. */
export const bookingOrderId = (bookingId: string) => `vh_${bookingId}_${Date.now().toString(36)}`;
export const bookingIdOfOrder = (orderId: string) => /^vh_([a-z0-9]{20,})_[a-z0-9]+$/.exec(orderId)?.[1] ?? null;

export type Settled = "PAID" | "NOT_PAID" | "PAID_NEEDS_DESK" | "UNKNOWN";

/**
 * Asks Cashfree whether the booking's order was paid, and if so confirms the
 * booking. Safe to call any number of times; only the gateway's answer counts.
 * Pass orderId to check one attempt; otherwise the latest attempt is checked.
 */
export async function settleGatewayPayment(bookingId: string, orderId?: string): Promise<Settled> {
  const booking = await db.onlineBooking.findUnique({ where: { id: bookingId } });
  if (!booking?.gatewayOrderId || !gatewayReady()) return "UNKNOWN";
  if (booking.status === "CONFIRMED") return "PAID";
  if (booking.status === "CANCELLED") return "NOT_PAID";

  let order;
  try {
    order = await getOrder(orderId ?? booking.gatewayOrderId);
  } catch {
    return "UNKNOWN";
  }
  if (order.order_status !== "PAID") return "NOT_PAID";

  // The amount must be the fee in full; anything else goes to the desk.
  const paidPaise = Math.round(Number(order.order_amount) * 100);
  const problem = paidPaise !== booking.feePaise
    ? `Paid ${(paidPaise / 100).toFixed(2)} online, but the fee is ${(booking.feePaise / 100).toFixed(2)}.`
    : null;
  const result = problem
    ? { error: problem }
    : await confirmBooking({ bookingId: booking.id, payBy: "GATEWAY", staffUserId: null, reference: order.order_id });
  if (!("error" in result)) return "PAID";

  // Money was taken but the visit could not be booked (for example the session filled up).
  const marked = await db.onlineBooking.updateMany({
    where: { id: booking.id, status: { in: ["AWAITING_PAYMENT", "CHECKING_PAYMENT"] } },
    data: {
      status: "CHECKING_PAYMENT", payBy: "GATEWAY",
      problem: `Payment received. ${result.error} The hospital will call you to fix a time.`,
    },
  });
  // Tell the hospital the first time only.
  if (marked.count > 0 && !booking.problem) {
    const origin = await siteUrl();
    after(() => sendHospitalAlert(booking.id, origin, { kind: "paid-needs-desk" }));
  }
  return "PAID_NEEDS_DESK";
}
