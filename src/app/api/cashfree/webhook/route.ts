import { createHmac, timingSafeEqual } from "node:crypto";
import { after } from "next/server";
import { runAutopay } from "@/features/billing/autopay";
import { runPayLinks } from "@/features/billing/pay-links";
import { bookingIdOfOrder, settleGatewayPayment } from "@/features/consultation/gateway";
import { settleVisitFee } from "@/features/consultation/visit-fee";
import { db } from "@/lib/db";
import { siteUrl } from "@/lib/site";

/**
 * Cashfree calls this when something changes. The message only says "look
 * again": the app then asks Cashfree directly, so a forged or repeated call
 * can never mark money as received. Set this address in the Cashfree
 * dashboard under Developers, Webhooks: https://<site>/api/cashfree/webhook
 */
export async function POST(request: Request) {
  const secret = process.env.CASHFREE_SECRET_KEY;
  const signature = request.headers.get("x-webhook-signature");
  const timestamp = request.headers.get("x-webhook-timestamp");
  const raw = await request.text();
  if (!secret || !signature || !timestamp) return new Response("Missing signature", { status: 400 });

  const expected = createHmac("sha256", secret).update(timestamp + raw).digest("base64");
  const given = Buffer.from(signature);
  if (given.length !== Buffer.byteLength(expected) || !timingSafeEqual(given, Buffer.from(expected))) {
    return new Response("Bad signature", { status: 401 });
  }

  let event: { type?: string; data?: Record<string, unknown> } = {};
  try {
    event = JSON.parse(raw);
  } catch {
    return new Response("Bad body", { status: 400 });
  }
  const data = event.data ?? {};
  const details = data.subscription_details as { subscription_id?: string } | undefined;
  const subscriptionId = details?.subscription_id ?? (typeof data.subscription_id === "string" ? data.subscription_id : null);
  if (event.type?.startsWith("SUBSCRIPTION") && subscriptionId) {
    const mandate = await db.autopayMandate.findUnique({ where: { subscriptionId }, select: { id: true } });
    if (mandate) after(() => runAutopay({ force: true, mandateIds: [mandate.id] }));
  }
  // Payments on a bill's payment link.
  const order = data.order as { order_id?: string } | undefined;
  if (order?.order_id) {
    // A patient's own online booking, even if they closed the page after paying.
    const bookingId = bookingIdOfOrder(order.order_id);
    if (bookingId && await db.onlineBooking.findUnique({ where: { id: bookingId }, select: { id: true } })) {
      // An error answer makes Cashfree send the news again later.
      if ((await settleGatewayPayment(bookingId, order.order_id)) === "UNKNOWN") return new Response("Try again", { status: 503 });
    }
    const link = await db.paymentLink.findUnique({ where: { orderId: order.order_id }, select: { id: true } });
    if (link) after(() => runPayLinks({ force: true, linkIds: [link.id] }));
    // The fee of an online visit booked by staff.
    const visit = await db.appointment.findUnique({ where: { feeOrderId: order.order_id }, select: { id: true } });
    if (visit) {
      const origin = await siteUrl();
      after(() => settleVisitFee(visit.id, origin));
    }
  }
  return Response.json({ ok: true });
}
