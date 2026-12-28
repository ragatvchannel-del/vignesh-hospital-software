import "server-only";
import type { Prisma } from "@/generated/prisma/client";
import { secretCode } from "@/features/appointments/book";
import { gatewayCall, gatewayReady } from "@/features/consultation/cashfree";
import { AUTOPAY_USERNAME } from "@/features/consultation/rules";
import { writeAudit } from "@/lib/audit";
import { addDays, dayToDb, dbToDay, today } from "@/lib/dates";
import { db } from "@/lib/db";
import { AUTOPAY_MAX_PAISE, CHARGE_AHEAD_DAYS, LIVE_STATUSES, MAX_TRIES, OPEN_CHARGE_STATUSES } from "./autopay-rules";
import { planProgress } from "./emi";
import { OPEN_LINK_STATUSES } from "./pay-link-rules";
import { formatMoney } from "./money";
import { billNumber } from "./rules";

/** Cashfree must approve Subscriptions for the account first; then set CASHFREE_SUBSCRIPTIONS=on. */
export const autopayReady = () => gatewayReady() && process.env.CASHFREE_SUBSCRIPTIONS === "on";

type Subscription = {
  subscription_id: string;
  subscription_status: string;
  subscription_session_id?: string;
  authorization_details?: { authorization_status?: string | null; authorization_reference?: string | null } | null;
};
type SubscriptionPayment = {
  payment_id: string;
  cf_payment_id?: string | number | null;
  payment_type?: string;
  payment_status?: string;
  payment_amount?: number;
  failure_details?: { failure_reason?: string | null } | null;
};

const rupees = (paise: number) => Number((paise / 100).toFixed(2));
const sub = (id: string) => `/subscriptions/${encodeURIComponent(id)}`;

/** The account AutoPay debits are recorded under. It is never active, so nobody can sign in with it. */
async function autopayUserId(tx: Prisma.TransactionClient) {
  const user = await tx.user.upsert({
    where: { username: AUTOPAY_USERNAME },
    create: { username: AUTOPAY_USERNAME, name: "UPI AutoPay", role: "ACCOUNTS", passwordHash: "!", mustChangePassword: false, active: false },
    update: {},
    select: { id: true },
  });
  return user.id;
}

const planInclude = {
  bill: true,
  instalments: { orderBy: { number: "asc" } },
} satisfies Prisma.EmiPlanInclude;

function progressOf(plan: Prisma.EmiPlanGetPayload<{ include: typeof planInclude }>) {
  return planProgress(plan, plan.bill.paidPaise, plan.instalments.map((row) => ({ ...row, dueOn: dbToDay(row.dueOn) })), today());
}

/* ---------- Starting a mandate ---------- */

export async function startMandate(input: { planId: string; userId: string; email: string; returnBase: string; scope: Prisma.BillWhereInput }) {
  if (!autopayReady()) return { error: "Online payments are not set up, so AutoPay cannot be used yet." } as const;
  return db.$transaction(async (tx) => {
    // Locks the plan, so two clicks cannot make two mandates.
    await tx.$queryRaw`SELECT "id" FROM "EmiPlan" WHERE "id" = ${input.planId} FOR UPDATE`;
    const plan = await tx.emiPlan.findFirst({ where: { id: input.planId, bill: input.scope }, include: { ...planInclude, mandates: true } });
    if (!plan || plan.cancelledAt || plan.bill.cancelledAt) return { error: "This instalment plan is not running." } as const;
    if (!plan.phone) return { error: "Add the customer's phone number to the plan first. Stop the plan and make it again with the phone." } as const;
    if (plan.mandates.some((m) => LIVE_STATUSES.includes(m.status))) return { error: "AutoPay is already set up for this plan." } as const;
    const progress = progressOf(plan);
    if (progress.complete) return { error: "All instalments are already paid." } as const;
    const maxPaise = Math.max(...progress.rows.filter((row) => row.owingPaise > 0).map((row) => row.amountPaise));
    if (maxPaise > AUTOPAY_MAX_PAISE) {
      return { error: `AutoPay can take at most ${formatMoney(AUTOPAY_MAX_PAISE)} at a time, and an instalment here is ${formatMoney(maxPaise)}. Use more months, or collect at the counter.` } as const;
    }

    const number = billNumber(plan.bill);
    const subscriptionId = `vh-emi-${plan.id}-${plan.mandates.length + 1}`;
    const code = secretCode();
    const lastDue = progress.rows[progress.rows.length - 1].dueOn;
    const created = await gatewayCall<Subscription>("/subscriptions", {
      method: "POST",
      body: JSON.stringify({
        subscription_id: subscriptionId,
        customer_details: { customer_name: plan.bill.customerName.slice(0, 100), customer_email: input.email, customer_phone: plan.phone },
        plan_details: {
          plan_name: `Bill ${number.replace("/", "-")} EMI`,
          plan_type: "ON_DEMAND",
          plan_currency: "INR",
          plan_max_amount: rupees(maxPaise),
          plan_note: "No interest monthly instalments",
        },
        authorization_details: { authorization_amount: 1, authorization_amount_refund: true, payment_methods: ["upi"] },
        subscription_meta: { return_url: `${input.returnBase}/autopay/${code}?back=1` },
        subscription_expiry_time: `${addDays(lastDue, 90)}T23:59:59+05:30`,
      }),
    }).catch((error: Error) => ({ error: error.message }) as const);
    if ("error" in created) return { error: `Cashfree did not accept it. ${created.error}` } as const;

    const mandate = await tx.autopayMandate.create({
      data: {
        planId: plan.id, subscriptionId, code, sessionId: created.subscription_session_id ?? "",
        status: created.subscription_status ?? "INITIALIZED", maxPaise, madeById: input.userId,
      },
    });
    await writeAudit(tx, {
      userId: input.userId, action: "autopay.start", entity: "AutopayMandate", entityId: mandate.id,
      details: { bill: number, subscriptionId, maxPaise },
    });
    return { mandate } as const;
  }, { timeout: 30_000 });
}

/* ---------- Reading Cashfree's news ---------- */

/** Records a debit that arrived as a payment on the bill. Safe to run any number of times. */
async function recordDebit(chargeId: string, cfPaymentId: string) {
  return db.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT "id" FROM "AutopayCharge" WHERE "id" = ${chargeId} FOR UPDATE`;
    const charge = await tx.autopayCharge.findUniqueOrThrow({ where: { id: chargeId }, include: { mandate: { include: { plan: true } } } });
    if (charge.billPaymentId) return;
    const billId = charge.mandate.plan.billId;
    await tx.$queryRaw`SELECT "id" FROM "Bill" WHERE "id" = ${billId} FOR UPDATE`;
    const bill = await tx.bill.findUniqueOrThrow({ where: { id: billId } });
    const due = bill.cancelledAt ? 0 : bill.totalPaise - bill.paidPaise;
    const amount = Math.min(charge.amountPaise, due);
    const userId = await autopayUserId(tx);
    let paymentId: string | null = null;
    if (amount > 0) {
      const payment = await tx.payment.create({
        data: { billId, method: "ONLINE", amountPaise: amount, reference: `UPI AutoPay ${cfPaymentId}`.slice(0, 60), takenById: userId },
      });
      await tx.bill.update({ where: { id: billId }, data: { paidPaise: { increment: amount } } });
      paymentId = payment.id;
    }
    await tx.autopayCharge.update({ where: { id: charge.id }, data: { status: "SUCCESS", billPaymentId: paymentId } });
    if (amount < charge.amountPaise) {
      await tx.autopayMandate.update({
        where: { id: charge.mandateId },
        data: { problem: `${formatMoney(charge.amountPaise - amount)} was debited by AutoPay but was not due on the bill. Return it to the customer.` },
      });
    }
    await writeAudit(tx, {
      userId, action: "autopay.debit", entity: "Bill", entityId: billId,
      details: { bill: billNumber(bill), debitedPaise: charge.amountPaise, recordedPaise: amount, paymentId: charge.paymentId },
    });
  });
}

/** Brings one mandate up to date with Cashfree, then asks for any debits that are due soon. */
export async function syncMandate(mandateId: string) {
  const mandate = await db.autopayMandate.findUniqueOrThrow({ where: { id: mandateId }, include: { charges: true } });
  const found = await gatewayCall<Subscription>(sub(mandate.subscriptionId));
  const auth = found.authorization_details?.authorization_status;
  // An approval that failed leaves the subscription waiting; it can only be set up again.
  const status = found.subscription_status === "INITIALIZED" && auth === "FAILED" ? "AUTH_FAILED" : found.subscription_status;
  await db.autopayMandate.update({
    where: { id: mandate.id },
    data: { status, reference: found.authorization_details?.authorization_reference ?? mandate.reference, checkedAt: new Date() },
  });

  if (mandate.charges.length) {
    const payments = (await gatewayCall<SubscriptionPayment[] | null>(`${sub(mandate.subscriptionId)}/payments`)) ?? [];
    for (const charge of mandate.charges) {
      const payment = payments.find((p) => p.payment_id === charge.paymentId);
      if (!payment?.payment_status || charge.billPaymentId) continue;
      if (payment.payment_status === "SUCCESS") {
        await recordDebit(charge.id, String(payment.cf_payment_id ?? payment.payment_id));
      } else if (payment.payment_status !== charge.status) {
        await db.autopayCharge.update({
          where: { id: charge.id },
          data: { status: payment.payment_status, failureReason: payment.failure_details?.failure_reason ?? null },
        });
      }
    }
  }

  const plan = await db.emiPlan.findUniqueOrThrow({ where: { id: mandate.planId }, include: planInclude });
  const ended = Boolean(plan.cancelledAt || plan.bill.cancelledAt) || progressOf(plan).complete;
  if (ended && LIVE_STATUSES.includes(status)) return stopMandate(mandate.id);
  if (status === "ACTIVE") await raiseCharges(mandate.id);
}

/* ---------- Asking for debits ---------- */

async function raiseCharges(mandateId: string) {
  const day = today();
  await db.$transaction(async (tx) => {
    // Locks the mandate, so two runs at once cannot ask twice.
    await tx.$queryRaw`SELECT "id" FROM "AutopayMandate" WHERE "id" = ${mandateId} FOR UPDATE`;
    const mandate = await tx.autopayMandate.findUniqueOrThrow({ where: { id: mandateId }, include: { charges: true, plan: { include: planInclude } } });
    if (mandate.status !== "ACTIVE" || mandate.plan.cancelledAt || mandate.plan.bill.cancelledAt) return;
    // While a payment link is open on the bill, the customer may be paying that way; debit after it closes.
    if (await tx.paymentLink.count({ where: { billId: mandate.plan.billId, status: { in: OPEN_LINK_STATUSES } } })) return;
    const progress = progressOf(mandate.plan);
    for (const row of progress.rows) {
      if (row.owingPaise === 0 || row.dueOn > addDays(day, CHARGE_AHEAD_DAYS)) continue;
      const instalment = mandate.plan.instalments.find((i) => i.number === row.number)!;
      const tries = mandate.charges.filter((c) => c.instalmentId === instalment.id);
      if (tries.some((c) => OPEN_CHARGE_STATUSES.includes(c.status) || (c.status === "SUCCESS" && !c.billPaymentId))) continue;
      if (tries.length >= MAX_TRIES) continue;
      // After a failed debit, wait a day before asking again.
      if (tries.some((c) => c.updatedAt >= new Date(`${day}T00:00:00+05:30`))) continue;
      const scheduledOn = row.dueOn > day ? row.dueOn : addDays(day, 1);
      const paymentId = `${mandate.subscriptionId}-i${row.number}-t${tries.length + 1}`;
      let status = "INITIALIZED";
      let failureReason: string | null = null;
      try {
        const made = await gatewayCall<SubscriptionPayment>("/subscriptions/pay", {
          method: "POST",
          body: JSON.stringify({
            subscription_id: mandate.subscriptionId,
            payment_id: paymentId,
            payment_type: "CHARGE",
            payment_amount: rupees(row.owingPaise),
            payment_schedule_date: `${scheduledOn}T10:00:00+05:30`,
            payment_remarks: `Instalment ${row.number}`,
          }),
        });
        status = made.payment_status ?? status;
      } catch (error) {
        status = "FAILED";
        failureReason = (error as Error).message.slice(0, 300);
      }
      await tx.autopayCharge.create({
        data: { mandateId, instalmentId: instalment.id, paymentId, amountPaise: row.owingPaise, scheduledOn: dayToDb(scheduledOn), status, failureReason },
      });
    }
  }, { timeout: 60_000 });
}

/* ---------- Stopping ---------- */

/** Cancels debits still on their way and the mandate itself. */
export async function stopMandate(mandateId: string) {
  const mandate = await db.autopayMandate.findUniqueOrThrow({ where: { id: mandateId }, include: { charges: true } });
  for (const charge of mandate.charges.filter((c) => OPEN_CHARGE_STATUSES.includes(c.status))) {
    try {
      await gatewayCall(`${sub(mandate.subscriptionId)}/payments/${encodeURIComponent(charge.paymentId)}/manage`, {
        method: "POST",
        body: JSON.stringify({ subscription_id: mandate.subscriptionId, payment_id: charge.paymentId, action: "CANCEL" }),
      });
      await db.autopayCharge.update({ where: { id: charge.id }, data: { status: "CANCELLED" } });
    } catch {
      // Too late to cancel: if the money comes, the next check records it.
    }
  }
  let status = mandate.status;
  if (LIVE_STATUSES.includes(mandate.status)) {
    try {
      const stopped = await gatewayCall<Subscription>(`${sub(mandate.subscriptionId)}/manage`, {
        method: "POST",
        body: JSON.stringify({ subscription_id: mandate.subscriptionId, action: "CANCEL" }),
      });
      status = stopped.subscription_status ?? "CANCELLED";
    } catch {
      // A mandate never approved cannot be cancelled; it simply ends.
      status = "CANCELLED";
    }
  }
  await db.autopayMandate.update({ where: { id: mandate.id }, data: { status, checkedAt: new Date() } });
}

export async function stopMandatesOfBill(billId: string) {
  const live = await db.autopayMandate.findMany({ where: { plan: { billId }, status: { in: LIVE_STATUSES } }, select: { id: true } });
  for (const mandate of live) await stopMandate(mandate.id).catch(() => {});
}
export async function stopMandatesOfPlan(planId: string) {
  const live = await db.autopayMandate.findMany({ where: { planId, status: { in: LIVE_STATUSES } }, select: { id: true } });
  for (const mandate of live) await stopMandate(mandate.id).catch(() => {});
}

/* ---------- The regular check ---------- */

let running: Promise<number> | null = null;

/**
 * Checks every mandate that has not ended, at most every 20 minutes each unless
 * forced. Runs after staff pages load and when Cashfree sends news, so no timer
 * service is needed. Only Cashfree's own answer ever marks money as received.
 */
export function runAutopay(options: { force?: boolean; mandateIds?: string[] } = {}) {
  if (!autopayReady()) return Promise.resolve(0);
  if (running && !options.force) return running;
  const job = (async () => {
    const since = new Date(Date.now() - 20 * 60_000);
    const mandates = await db.autopayMandate.findMany({
      where: {
        status: { in: LIVE_STATUSES },
        ...(options.mandateIds && { id: { in: options.mandateIds } }),
        ...(!options.force && { OR: [{ checkedAt: null }, { checkedAt: { lt: since } }] }),
      },
      select: { id: true },
    });
    let checked = 0;
    for (const mandate of mandates) {
      try {
        await syncMandate(mandate.id);
        checked += 1;
      } catch (error) {
        console.error("AutoPay check failed", mandate.id, error);
      }
    }
    return checked;
  })();
  if (!options.force) running = job.finally(() => { running = null; });
  return job;
}

/** Money AutoPay may still take on a bill, so the counter does not take it twice. */
export async function openDebitsOnBill(billId: string) {
  const { _sum } = await db.autopayCharge.aggregate({
    where: { status: { in: OPEN_CHARGE_STATUSES }, mandate: { plan: { billId } } },
    _sum: { amountPaise: true },
  });
  return _sum.amountPaise ?? 0;
}
