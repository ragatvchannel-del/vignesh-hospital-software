import "server-only";

// Cashfree takes online payments. Keys come from .env: CASHFREE_APP_ID,
// CASHFREE_SECRET_KEY and CASHFREE_ENV ("sandbox" for testing, "production" for real money).
const VERSION = "2025-01-01";

export const gatewayMode = () => (process.env.CASHFREE_ENV === "production" ? "production" : "sandbox");
export const gatewayReady = () => Boolean(process.env.CASHFREE_APP_ID && process.env.CASHFREE_SECRET_KEY);
const base = () => (gatewayMode() === "production" ? "https://api.cashfree.com/pg" : "https://sandbox.cashfree.com/pg");

async function call<T>(path: string, init: RequestInit = {}) {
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
  if (!response.ok) throw new Error(`Payment gateway: ${body.message ?? response.statusText} (${response.status})`);
  return body as T;
}

type Order = { order_id: string; order_status: "ACTIVE" | "PAID" | "EXPIRED" | "TERMINATED" | "TERMINATION_REQUESTED"; order_amount: number; payment_session_id?: string };

export function createOrder(input: { orderId: string; paise: number; customer: { id: string; name: string; phone: string }; returnUrl: string; note: string }) {
  return call<Order>("/orders", {
    method: "POST",
    body: JSON.stringify({
      order_id: input.orderId,
      order_amount: input.paise / 100,
      order_currency: "INR",
      order_note: input.note,
      customer_details: { customer_id: input.customer.id, customer_name: input.customer.name, customer_phone: input.customer.phone },
      order_meta: { return_url: input.returnUrl },
    }),
  });
}

/** The gateway's own word on an order; never trust the browser's redirect alone. */
export const getOrder = (orderId: string) => call<Order>(`/orders/${encodeURIComponent(orderId)}`);
