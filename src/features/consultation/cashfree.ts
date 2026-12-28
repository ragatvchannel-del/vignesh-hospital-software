import "server-only";

// Cashfree takes online payments. Keys come from .env: CASHFREE_APP_ID,
// CASHFREE_SECRET_KEY and CASHFREE_ENV ("sandbox" for testing, "production" for real money).
const VERSION = "2025-01-01";

export class GatewayError extends Error {
  constructor(message: string, readonly status: number) { super(message); }
}

export const gatewayMode = () => (process.env.CASHFREE_ENV === "production" ? "production" : "sandbox");
export const gatewayReady = () => Boolean(process.env.CASHFREE_APP_ID && process.env.CASHFREE_SECRET_KEY);
const base = () =>
  gatewayMode() === "production"
    ? "https://api.cashfree.com/pg"
    // Tests can route sandbox calls through a local relay; never used with real money.
    : (process.env.CASHFREE_SANDBOX_BASE ?? "https://sandbox.cashfree.com/pg");

/** One call to Cashfree; a refusal is thrown with Cashfree's own message. */
export async function gatewayCall<T>(path: string, init: RequestInit = {}) {
  const response = await fetch(`${base()}${path}`, {
    ...init,
    headers: {
      "x-client-id": process.env.CASHFREE_APP_ID ?? "",
      "x-client-secret": process.env.CASHFREE_SECRET_KEY ?? "",
      "x-api-version": VERSION,
      "Content-Type": "application/json",
      Accept: "application/json",
    },
    cache: "no-store",
  });
  const body = await response.json().catch(() => ({}));
  if (!response.ok) throw new GatewayError(`Payment gateway: ${body.message ?? response.statusText} (${response.status})`, response.status);
  return body as T;
}

type Order = { order_id: string; order_status: "ACTIVE" | "PAID" | "EXPIRED" | "TERMINATED" | "TERMINATION_REQUESTED"; order_amount: number; payment_session_id?: string };

export function createOrder(input: { orderId: string; paise: number; customer: { id: string; name: string; phone: string }; returnUrl: string; note: string; minutesOpen?: number }) {
  return gatewayCall<Order>("/orders", {
    method: "POST",
    body: JSON.stringify({
      order_id: input.orderId,
      order_amount: input.paise / 100,
      order_currency: "INR",
      order_note: input.note,
      ...(input.minutesOpen && { order_expiry_time: new Date(Date.now() + input.minutesOpen * 60_000).toISOString() }),
      customer_details: { customer_id: input.customer.id, customer_name: input.customer.name, customer_phone: input.customer.phone },
      order_meta: { return_url: input.returnUrl },
    }),
  });
}

/** The gateway's own word on an order; never trust the browser's redirect alone. */
export const getOrder = (orderId: string) => gatewayCall<Order>(`/orders/${encodeURIComponent(orderId)}`);
