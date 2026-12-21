import "server-only";
import { db } from "@/lib/db";
import { gatewayReady, getOrder } from "./cashfree";
import { confirmBooking } from "./confirm";

export type Settled = "PAID" | "NOT_PAID" | "PAID_NEEDS_DESK" | "UNKNOWN";

/**
 * Asks Cashfree whether the booking's order was paid, and if so confirms the
 * booking. Safe to call any number of times; only the gateway's answer counts.
 */
export async function settleGatewayPayment(bookingId: string): Promise<Settled> {
  const booking = await db.onlineBooking.findUnique({ where: { id: bookingId } });
  if (!booking?.gatewayOrderId || !gatewayReady()) return "UNKNOWN";
  if (booking.status === "CONFIRMED") return "PAID";
  if (booking.status === "CANCELLED") return "NOT_PAID";

  let order;
  try {
    order = await getOrder(booking.gatewayOrderId);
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
  await db.onlineBooking.updateMany({
    where: { id: booking.id, status: { in: ["AWAITING_PAYMENT", "CHECKING_PAYMENT"] } },
    data: {
      status: "CHECKING_PAYMENT", payBy: "GATEWAY",
      problem: `Payment received. ${result.error} The hospital will call you to fix a time.`,
    },
  });
  return "PAID_NEEDS_DESK";
}
