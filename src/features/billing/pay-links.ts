import "server-only";
import type { Prisma } from "@/generated/prisma/client";
import { secretCode } from "@/features/appointments/book";
import { gatewayCall, gatewayReady, getOrder } from "@/features/consultation/cashfree";
import { PAYLINK_USERNAME } from "@/features/consultation/rules";
import { writeAudit } from "@/lib/audit";
import { db } from "@/lib/db";
import { OPEN_CHARGE_STATUSES } from "./autopay-rules";
import { formatMoney } from "./money";
import { linkAllowed, LINK_DAYS, MIN_LINK_PAISE, OPEN_LINK_STATUSES, paidWithLabel } from "./pay-link-rules";
import { billNumber } from "./rules";

export const payLinksReady = gatewayReady;

type OrderPayment = {
  cf_payment_id?: string | number | null;
  payment_status?: string;
  payment_amount?: number;
  payment_group?: string | null;
};

const order = (id: string) => `/orders/${encodeURIComponent(id)}`;

/** A time as Cashfree likes it, in India's time zone. */
function istTime(date: Date) {
  return `${new Date(date.getTime() + 330 * 60_000).toISOString().slice(0, 19)}+05:30`;
}

/** The account link payments are recorded under. It is never active, so nobody can sign in with it. */
async function linkUserId(tx: Prisma.TransactionClient) {
  const user = await tx.user.upsert({
    where: { username: PAYLINK_USERNAME },
    create: { username: PAYLINK_USERNAME, name: "Payment link", role: "ACCOUNTS", passwordHash: "!", mustChangePassword: false, active: false },
    update: {},
    select: { id: true },
  });
  return user.id;
}

/** What is due on a bill and not already on its way through AutoPay or another open link. */
export async function roomForLink(tx: Prisma.TransactionClient, bill: { id: string; totalPaise: number; paidPaise: number }) {
  const [charges, links] = await Promise.all([
    tx.autopayCharge.aggregate({
      where: { status: { in: OPEN_CHARGE_STATUSES }, billPaymentId: null, mandate: { plan: { billId: bill.id } } },
      _sum: { amountPaise: true },
    }),
    tx.paymentLink.aggregate({ where: { billId: bill.id, status: { in: OPEN_LINK_STATUSES } }, _sum: { amountPaise: true } }),
  ]);
  const due = bill.totalPaise - bill.paidPaise;
  return { due, autopay: charges._sum.amountPaise ?? 0, links: links._sum.amountPaise ?? 0, room: Math.max(due - (charges._sum.amountPaise ?? 0) - (links._sum.amountPaise ?? 0), 0) };
}

/* ---------- Making a link ---------- */

export async function startLink(input: {
  billId: string; amountPaise: number; phone: string; userId: string; returnBase: string; scope: Prisma.BillWhereInput;
}) {
  if (!payLinksReady()) return { error: "Online payments are not set up yet." } as const;
  return db.$transaction(async (tx) => {
    // Locks the bill, so two clicks cannot make two links for the same money.
    await tx.$queryRaw`SELECT "id" FROM "Bill" WHERE "id" = ${input.billId} FOR UPDATE`;
    const bill = await tx.bill.findFirst({ where: { AND: [{ id: input.billId }, input.scope] } });
    if (!bill) return { error: "This bill could not be found." } as const;
    if (bill.cancelledAt) return { error: "This bill is cancelled." } as const;
    if (!linkAllowed(bill.department)) return { error: "Only consultation bills can be paid through Cashfree. Take cash, card or UPI at the counter." } as const;
    const { due, autopay, links, room } = await roomForLink(tx, bill);
    if (due <= 0) return { error: "This bill is already fully paid." } as const;
    if (input.amountPaise < MIN_LINK_PAISE) return { error: `A link must be for at least ${formatMoney(MIN_LINK_PAISE)}.` } as const;
    if (input.amountPaise > room) {
      const busy = [autopay && `${formatMoney(autopay)} by UPI AutoPay`, links && `${formatMoney(links)} by an open link`].filter(Boolean).join(" and ");
      return {
        error: room > 0
          ? `Only ${formatMoney(room)} can go on a link${busy ? `; ${busy} is already being collected` : ""}.`
          : `Nothing more can go on a link: ${busy || "nothing is due"}.`,
      } as const;
    }

    const number = billNumber(bill);
    const code = secretCode();
    const orderId = `vh_b_${bill.id}_${Date.now().toString(36)}`;
    const expiresAt = new Date(Date.now() + LINK_DAYS * 86_400_000);
    const created = await gatewayCall<{ order_status?: string; payment_session_id?: string }>("/orders", {
      method: "POST",
      body: JSON.stringify({
        order_id: orderId,
        order_amount: Number((input.amountPaise / 100).toFixed(2)),
        order_currency: "INR",
        order_note: `Bill ${number}`,
        order_expiry_time: istTime(expiresAt),
        customer_details: { customer_id: `p${input.phone}`, customer_name: bill.customerName.slice(0, 100), customer_phone: input.phone },
        order_meta: { return_url: `${input.returnBase}/pay/${code}?back=1` },
        order_tags: { bill: number },
      }),
    }).catch((error: Error) => ({ error: error.message }) as const);
    if ("error" in created) return { error: `Cashfree did not accept it. ${created.error}` } as const;
    if (!created.payment_session_id) return { error: "Cashfree did not return a payment page. Try again." } as const;

    const link = await tx.paymentLink.create({
      data: {
        billId: bill.id, code, orderId, sessionId: created.payment_session_id, amountPaise: input.amountPaise,
        status: created.order_status ?? "ACTIVE", expiresAt, madeById: input.userId,
      },
    });
    await writeAudit(tx, {
      userId: input.userId, action: "paylink.start", entity: "PaymentLink", entityId: link.id,
      details: { bill: number, orderId, amountPaise: input.amountPaise },
    });
    return { link } as const;
  }, { timeout: 30_000 });
}

/* ---------- Reading Cashfree's news ---------- */

/** Puts a payment that arrived through a link on the bill. Safe to run any number of times. */
async function recordLinkPayment(linkId: string, payment: OrderPayment) {
  return db.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT "id" FROM "PaymentLink" WHERE "id" = ${linkId} FOR UPDATE`;
    const link = await tx.paymentLink.findUniqueOrThrow({ where: { id: linkId } });
    if (link.status === "PAID") return;
    await tx.$queryRaw`SELECT "id" FROM "Bill" WHERE "id" = ${link.billId} FOR UPDATE`;
    const bill = await tx.bill.findUniqueOrThrow({ where: { id: link.billId } });
    const paid = payment.payment_amount != null ? Math.round(payment.payment_amount * 100) : link.amountPaise;
    const due = bill.cancelledAt ? 0 : bill.totalPaise - bill.paidPaise;
    const amount = Math.min(paid, Math.max(due, 0));
    const paidWith = paidWithLabel(payment.payment_group);
    const cfId = String(payment.cf_payment_id ?? link.orderId);
    const userId = await linkUserId(tx);
    let paymentId: string | null = null;
    if (amount > 0) {
      const made = await tx.payment.create({
        data: { billId: bill.id, method: "ONLINE", amountPaise: amount, reference: `${paidWith}, Cashfree ${cfId}`.slice(0, 60), takenById: userId },
      });
      await tx.bill.update({ where: { id: bill.id }, data: { paidPaise: { increment: amount } } });
      paymentId = made.id;
    }
    await tx.paymentLink.update({
      where: { id: link.id },
      data: {
        status: "PAID", paidWith, paymentId, checkedAt: new Date(),
        problem: amount < paid ? `${formatMoney(paid - amount)} was paid through this link but was not due on the bill. Return it to the customer.` : null,
      },
    });
    await writeAudit(tx, {
      userId, action: "paylink.paid", entity: "Bill", entityId: bill.id,
      details: { bill: billNumber(bill), paidPaise: paid, recordedPaise: amount, paidWith, cfPaymentId: cfId },
    });
  });
}

/** Asks Cashfree how a link's order stands, and records the money if it was paid. */
export async function settleLink(linkId: string) {
  const link = await db.paymentLink.findUniqueOrThrow({ where: { id: linkId } });
  if (link.status === "PAID") return "PAID";
  const found = await getOrder(link.orderId);
  if (found.order_status === "PAID") {
    const payments = (await gatewayCall<OrderPayment[] | null>(`${order(link.orderId)}/payments`)) ?? [];
    const success = payments.find((p) => p.payment_status === "SUCCESS") ?? { payment_amount: found.order_amount };
    await recordLinkPayment(link.id, success);
    return "PAID";
  }
  await db.paymentLink.update({ where: { id: link.id }, data: { status: found.order_status, checkedAt: new Date() } });
  return found.order_status;
}

/** How the customer's latest try on a link went, such as FAILED or PENDING; null if they have not tried. */
export async function lastAttempt(orderId: string) {
  const payments = (await gatewayCall<(OrderPayment & { payment_time?: string })[] | null>(`${order(orderId)}/payments`)) ?? [];
  const latest = [...payments].sort((a, b) => String(b.payment_time ?? "").localeCompare(String(a.payment_time ?? "")))[0];
  return latest?.payment_status ?? null;
}

/* ---------- Cancelling ---------- */

/** Closes the link at Cashfree. If the customer paid just before, the money is recorded instead. */
export async function cancelLink(linkId: string) {
  const link = await db.paymentLink.findUniqueOrThrow({ where: { id: linkId } });
  if (link.status === "ACTIVE") {
    await gatewayCall(order(link.orderId), { method: "PATCH", body: JSON.stringify({ order_status: "TERMINATED" }) }).catch(() => {
      // Refused when a payment is under way or done; reading the order below tells which.
    });
  }
  // Cashfree first answers "termination requested"; it usually finishes within a few seconds.
  let status = await settleLink(link.id);
  for (let i = 0; i < 4 && status === "TERMINATION_REQUESTED"; i++) {
    await new Promise((resolve) => setTimeout(resolve, 1500));
    status = await settleLink(link.id);
  }
  return status;
}

/** After the counter took money or the bill was cancelled: closes links that now ask for more than is due. */
export async function closeLinksBeyondDue(billId: string) {
  const open = await db.paymentLink.findMany({ where: { billId, status: { in: OPEN_LINK_STATUSES } }, orderBy: { createdAt: "asc" } });
  for (const link of open) {
    try {
      // A link paid meanwhile counts first.
      if ((await settleLink(link.id)) === "PAID") continue;
      const bill = await db.bill.findUniqueOrThrow({ where: { id: billId } });
      const due = bill.cancelledAt ? 0 : bill.totalPaise - bill.paidPaise;
      if (link.amountPaise > due) await cancelLink(link.id);
    } catch (error) {
      console.error("Payment link close failed", link.id, error);
    }
  }
}

/* ---------- The regular check ---------- */

let running: Promise<number> | null = null;

/**
 * Checks links the customer may still pay, each at most every 10 minutes unless
 * forced. Runs after staff pages load and when Cashfree sends news. Only
 * Cashfree's own answer ever marks money as received.
 */
export function runPayLinks(options: { force?: boolean; linkIds?: string[] } = {}) {
  if (!payLinksReady()) return Promise.resolve(0);
  if (running && !options.force) return running;
  const job = (async () => {
    const since = new Date(Date.now() - 10 * 60_000);
    const links = await db.paymentLink.findMany({
      where: {
        status: { in: OPEN_LINK_STATUSES },
        ...(options.linkIds && { id: { in: options.linkIds } }),
        ...(!options.force && { OR: [{ checkedAt: null }, { checkedAt: { lt: since } }] }),
      },
      select: { id: true },
    });
    let checked = 0;
    for (const link of links) {
      try {
        await settleLink(link.id);
        checked += 1;
      } catch (error) {
        console.error("Payment link check failed", link.id, error);
      }
    }
    return checked;
  })();
  if (!options.force) running = job.finally(() => { running = null; });
  return job;
}
