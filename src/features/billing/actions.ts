"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { after } from "next/server";
import { z } from "zod";
import { Prisma } from "@/generated/prisma/client";
import { writeAudit } from "@/lib/audit";
import { today } from "@/lib/dates";
import { db } from "@/lib/db";
import { requireModule } from "@/lib/session";
import { returnToStock, StockShortage, takeFromStock } from "@/features/stock/movement";
import { stopMandatesOfBill } from "./autopay";
import { closeLinksBeyondDue } from "./pay-links";
import { OPEN_CHARGE_STATUSES } from "./autopay-rules";
import { usableCoupon } from "./coupon-check";
import { couponDiscount } from "./coupons";
import { calculateBill, formatMoney, GST_RATES, MAX_BILL_PAISE, parseMoney } from "./money";
import { billScope, getSettings } from "./queries";
import { billNumber, DEPARTMENTS, departmentsFor, financialYearOf, isManager, MANAGER_ROLES, METHODS, PRICE_ROLES } from "./rules";

export type BillingState = { error?: string; success?: string; savedBillId?: string; values?: Record<string, string> } | undefined;

const id = z.string().min(1).max(50);
const text = (max: number) => z.string().trim().max(max, `Keep this under ${max} characters.`);
class LabOrderBilled extends Error {}
class CouponProblem extends Error {}
const isDuplicate = (error: unknown) => error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002";

const billSchema = z.object({
  requestKey: z.uuid(),
  department: z.enum(DEPARTMENTS),
  patientId: id.nullable(),
  appointmentId: id.nullable(),
  labOrderId: id.nullable().optional(),
  customerName: text(100),
  customerPhone: z.string().transform((v) => v.replace(/\D/g, "").slice(-10)).refine((v) => v === "" || v.length === 10, "Enter a 10-digit phone number, or leave it empty."),
  lines: z
    .array(z.object({
      serviceId: id.nullable(),
      name: text(120).min(1),
      unitPricePaise: z.number().int().min(0).max(MAX_BILL_PAISE),
      quantity: z.number().int("Quantities must be whole numbers.").min(1, "Each quantity must be at least 1.").max(10_000, "A quantity is too high."),
    }))
    .min(1, "Add at least one item.")
    .max(100, "A bill can have at most 100 items."),
  discountPaise: z.number().int().min(0),
  discountReason: text(200),
  couponCode: text(40).optional(),
  expectedTotalPaise: z.number().int(),
  paidPaise: z.number().int().min(0),
  method: z.enum(METHODS),
  reference: text(60),
});
export type BillDraft = z.input<typeof billSchema>;

export async function createBill(_: BillingState, form: FormData): Promise<BillingState> {
  const user = await requireModule("billing");
  let draft: unknown;
  try {
    draft = JSON.parse(String(form.get("draft")));
  } catch {
    return { error: "The bill could not be read. Reload the page and try again." };
  }
  const parsed = billSchema.safeParse(draft);
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const input = parsed.data;
  const manager = isManager(user.role);

  if (!departmentsFor(user.role).includes(input.department)) return { error: "You cannot bill for this department." };
  if (!manager && input.discountPaise > 0) return { error: "Only Admin or Accounts can give a discount." };
  if (!manager && input.lines.some((line) => !line.serviceId)) return { error: "Only Admin or Accounts can add items that are not on the price list." };
  if (input.discountPaise > 0 && input.discountReason.length < 3) return { error: "Enter a reason for the discount." };
  if (input.couponCode && input.discountPaise > 0) return { error: "Use either a coupon or a discount, not both." };

  const alreadySaved = await db.bill.findUnique({ where: { requestKey: input.requestKey }, select: { id: true } });
  if (alreadySaved) return { error: "This bill has already been saved.", savedBillId: alreadySaved.id };

  const patient = input.patientId
    ? await db.patient.findUnique({ where: { id: input.patientId }, select: { id: true, name: true, phone: true } })
    : null;
  if (input.patientId && !patient) return { error: "The patient could not be found." };
  if (!patient && input.customerName.length < 2) return { error: "Enter the customer's name." };
  if (input.appointmentId) {
    const visit = await db.appointment.findFirst({ where: { id: input.appointmentId, patientId: patient?.id ?? "" }, select: { id: true } });
    if (!visit) return { error: "The appointment does not belong to this patient." };
  }
  if (input.labOrderId) {
    if (input.department !== "LAB") return { error: "A lab order is billed as a Lab bill." };
    const labOrder = await db.labOrder.findFirst({
      where: { id: input.labOrderId, patientId: patient?.id ?? "", status: { not: "CANCELLED" } },
      select: { bill: { select: { cancelledAt: true } } },
    });
    if (!labOrder) return { error: "The lab order could not be found, or it is cancelled." };
    if (labOrder.bill && !labOrder.bill.cancelledAt) return { error: "This lab order already has a bill." };
  }

  // Names, prices and tax always come from the price list, never from the browser.
  const serviceIds = input.lines.flatMap((line) => line.serviceId ?? []);
  const services = await db.service.findMany({ where: { id: { in: serviceIds }, department: input.department, active: true } });
  const lines: { serviceId: string | null; name: string; taxCode: string | null; quantity: number; unitPricePaise: number; gstRateBp: number }[] = [];
  for (const line of input.lines) {
    const service = services.find((s) => s.id === line.serviceId);
    if (line.serviceId && !service) return { error: `"${line.name}" is no longer on the price list. Remove it and try again.` };
    lines.push({
      serviceId: service?.id ?? null,
      name: service?.name ?? line.name,
      taxCode: service?.taxCode ?? null,
      quantity: line.quantity,
      unitPricePaise: service?.pricePaise ?? line.unitPricePaise,
      gstRateBp: service?.gstRateBp ?? 0,
    });
  }

  // A coupon is checked here and again inside the transaction; its discount is worked out here, never taken from the browser.
  const customer = { patientId: patient?.id ?? null, phone: patient?.phone ?? (input.customerPhone || null) };
  let discountPaise = input.discountPaise;
  let discountReason = input.discountPaise > 0 ? input.discountReason : null;
  let couponId: string | null = null;
  if (input.couponCode) {
    const found = await usableCoupon(db, { code: input.couponCode, department: input.department, ...customer });
    if ("error" in found) return { error: found.error };
    const subtotal = lines.reduce((sum, line) => sum + line.quantity * line.unitPricePaise, 0);
    const offer = couponDiscount(found.coupon, subtotal);
    if (offer.problem) return { error: offer.problem };
    discountPaise = offer.discountPaise;
    discountReason = `Coupon ${found.coupon.code}: ${found.coupon.title}`;
    couponId = found.coupon.id;
  }

  const settings = await getSettings();
  const bill = calculateBill(lines, discountPaise, settings.gstEnabled);
  if (bill.subtotalPaise > MAX_BILL_PAISE) return { error: "The bill is too large." };
  if (bill.totalPaise < 0) return { error: "The discount is more than the bill." };
  if (bill.totalPaise !== input.expectedTotalPaise) {
    return { error: `A price has changed, so the total is now ${formatMoney(bill.totalPaise)}. Reload the page to use the new prices.` };
  }
  if (input.paidPaise > bill.totalPaise) return { error: "The amount paid is more than the bill." };

  const financialYear = financialYearOf(today());
  let billId: string;
  try {
    billId = await db.$transaction(async (tx) => {
      // Updating the counter locks it, so numbers are in order with no gaps.
      const { last: serial } = await tx.billCounter.upsert({
        where: { financialYear },
        create: { financialYear, last: 1 },
        update: { last: { increment: 1 } },
      });
      if (couponId) {
        // Locks the coupon, so its last use cannot be taken by two bills.
        await tx.$queryRaw`SELECT "id" FROM "Coupon" WHERE "id" = ${couponId} FOR UPDATE`;
        const still = await usableCoupon(tx, { code: input.couponCode!, department: input.department, ...customer });
        if ("error" in still) throw new CouponProblem(still.error);
      }
      const saved = await tx.bill.create({
        data: {
          financialYear, serial, requestKey: input.requestKey, department: input.department,
          patientId: patient?.id, appointmentId: input.appointmentId,
          customerName: patient?.name ?? input.customerName,
          customerPhone: patient?.phone ?? (input.customerPhone || null),
          taxed: settings.gstEnabled, gstin: settings.gstEnabled ? settings.gstin : null,
          subtotalPaise: bill.subtotalPaise, discountPaise, discountReason, couponId,
          taxPaise: bill.taxPaise, totalPaise: bill.totalPaise, paidPaise: input.paidPaise, madeById: user.id,
          items: { create: bill.items.map((item, position) => ({ ...item, position })) },
          payments: input.paidPaise > 0
            ? { create: { method: input.method, amountPaise: input.paidPaise, reference: input.reference || null, takenById: user.id } }
            : undefined,
        },
      });
      await takeFromStock(tx, { billId: saved.id, userId: user.id, lines });
      if (input.labOrderId) {
        // Only an order with no live bill can take this one.
        const { count } = await tx.labOrder.updateMany({
          where: { id: input.labOrderId, status: { not: "CANCELLED" }, OR: [{ billId: null }, { bill: { cancelledAt: { not: null } } }] },
          data: { billId: saved.id },
        });
        if (count === 0) throw new LabOrderBilled();
      }
      await writeAudit(tx, {
        userId: user.id, action: "bill.create", entity: "Bill", entityId: saved.id,
        details: {
          number: billNumber(saved), department: input.department, totalPaise: bill.totalPaise,
          discountPaise, discountReason: saved.discountReason, paidPaise: input.paidPaise,
        },
      });
      return saved.id;
    });
  } catch (error) {
    if (error instanceof CouponProblem) return { error: error.message };
    if (error instanceof LabOrderBilled) return { error: "This lab order was billed by someone else just now. Check the lab order." };
    if (error instanceof StockShortage) return { error: `${error.message} Change the quantity or check the stock page.` };
    if (isDuplicate(error)) return { error: "This bill was just saved or another bill was saved at the same moment. Check the bill list before trying again." };
    throw error;
  }
  revalidatePath("/billing");
  revalidatePath("/stock", "layout");
  if (input.labOrderId) revalidatePath("/lab", "layout");
  redirect(`/billing/${billId}`);
}

/** Locks one bill, so two people cannot take or return the same money. */
async function lockBill(tx: Prisma.TransactionClient, billId: string, where: Prisma.BillWhereInput) {
  await tx.$queryRaw`SELECT "id" FROM "Bill" WHERE "id" = ${billId} FOR UPDATE`;
  return tx.bill.findFirst({ where: { AND: [{ id: billId }, where] } });
}

const money = (message: string) =>
  z.string().transform((value, ctx) => {
    const paise = parseMoney(value);
    if (paise === null) ctx.addIssue({ code: "custom", message });
    return paise ?? 0;
  });

const paymentSchema = z.object({
  id,
  amount: money("Enter an amount such as 500 or 500.50.").refine((paise) => paise > 0, "Enter an amount above zero."),
  method: z.enum(METHODS),
  reference: text(60),
});

export async function addPayment(_: BillingState, form: FormData): Promise<BillingState> {
  const user = await requireModule("billing");
  const parsed = paymentSchema.safeParse(Object.fromEntries(form));
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const { amount, method, reference } = parsed.data;
  const error = await db.$transaction(async (tx) => {
    const bill = await lockBill(tx, parsed.data.id, billScope(user.role));
    if (!bill) return "This bill could not be found.";
    if (bill.cancelledAt) return "This bill is cancelled.";
    const due = bill.totalPaise - bill.paidPaise;
    if (due === 0) return "This bill is already fully paid.";
    if (amount > due) return `Only ${formatMoney(due)} is due.`;
    // Money UPI AutoPay is already collecting must not be taken again at the counter.
    const { _sum } = await tx.autopayCharge.aggregate({
      where: { status: { in: OPEN_CHARGE_STATUSES }, mandate: { plan: { billId: bill.id } } },
      _sum: { amountPaise: true },
    });
    const coming = _sum.amountPaise ?? 0;
    if (coming > 0 && amount > due - coming) {
      return due - coming > 0
        ? `UPI AutoPay is already collecting ${formatMoney(coming)} of this. Take at most ${formatMoney(due - coming)} now.`
        : `UPI AutoPay is already collecting the ${formatMoney(coming)} due. Nothing more can be taken now.`;
    }
    await tx.payment.create({ data: { billId: bill.id, amountPaise: amount, method, reference: reference || null, takenById: user.id } });
    await tx.bill.update({ where: { id: bill.id }, data: { paidPaise: { increment: amount } } });
    await writeAudit(tx, {
      userId: user.id, action: "bill.payment", entity: "Bill", entityId: bill.id, details: { amountPaise: amount, method },
    });
    return null;
  });
  // A link asking for more than is now due is closed, so the customer cannot pay twice.
  if (!error) after(() => closeLinksBeyondDue(parsed.data.id));
  revalidatePath("/billing", "layout");
  return error ? { error } : { success: `${formatMoney(amount)} received.` };
}

const cancelSchema = z.object({
  id,
  reason: z.string().trim().min(3, "Enter why the bill is cancelled.").max(200),
  method: z.enum(METHODS).optional(),
});

/** Cancels the whole bill and records the return of everything paid on it. */
export async function cancelBill(_: BillingState, form: FormData): Promise<BillingState> {
  const user = await requireModule("billing", MANAGER_ROLES);
  const parsed = cancelSchema.safeParse(Object.fromEntries(form));
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const { reason, method } = parsed.data;
  const error = await db.$transaction(async (tx) => {
    const bill = await lockBill(tx, parsed.data.id, billScope(user.role));
    if (!bill) return "This bill could not be found.";
    if (bill.cancelledAt) return "This bill is already cancelled.";
    if (bill.paidPaise > 0) {
      if (!method) return `${formatMoney(bill.paidPaise)} has been paid. Choose how it is returned.`;
      await tx.payment.create({ data: { billId: bill.id, kind: "REFUND", amountPaise: bill.paidPaise, method, takenById: user.id } });
    }
    await tx.bill.update({
      where: { id: bill.id },
      data: { paidPaise: 0, cancelledAt: new Date(), cancelReason: reason, cancelledById: user.id },
    });
    // An instalment plan ends with its bill.
    await tx.emiPlan.updateMany({
      where: { billId: bill.id, cancelledAt: null },
      data: { cancelledAt: new Date(), cancelReason: "The bill was cancelled.", cancelledById: user.id },
    });
    const restockedUnits = await returnToStock(tx, bill.id, user.id);
    await writeAudit(tx, {
      userId: user.id, action: "bill.cancel", entity: "Bill", entityId: bill.id,
      details: { number: billNumber(bill), reason, refundedPaise: bill.paidPaise, restockedUnits },
    });
    return null;
  });
  if (!error) after(async () => { await stopMandatesOfBill(parsed.data.id); await closeLinksBeyondDue(parsed.data.id); });
  revalidatePath("/billing", "layout");
  revalidatePath("/stock", "layout");
  revalidatePath("/lab", "layout");
  return error ? { error } : undefined;
}

const serviceSchema = z.object({
  department: z.enum(DEPARTMENTS, "Choose a department."),
  name: text(120).min(2, "Enter the item's name."),
  price: money("Enter a price such as 300 or 45.50."),
  gstRateBp: z.coerce.number().refine((v) => (GST_RATES as readonly number[]).includes(v), "Choose a GST rate."),
  taxCode: z.string().trim().regex(/^(\d{4,8})?$/, "The HSN or SAC code has 4 to 8 digits."),
  active: z.enum(["true", "false"]).default("true"),
});

export async function saveService(_: BillingState, form: FormData): Promise<BillingState> {
  const user = await requireModule("billing", PRICE_ROLES);
  const raw = Object.fromEntries(form) as Record<string, string>;
  const parsed = serviceSchema.safeParse(raw);
  if (!parsed.success) return { error: parsed.error.issues[0].message, values: raw };
  const { price, taxCode, active, ...rest } = parsed.data;
  const allowed = departmentsFor(user.role);
  if (!allowed.includes(rest.department)) return { error: "You cannot change prices for this department." };
  const data = { ...rest, pricePaise: price, taxCode: taxCode || null, active: active === "true" };

  const before = raw.id ? await db.service.findFirst({ where: { id: raw.id, department: { in: allowed } } }) : null;
  if (raw.id && !before) return { error: "This item could not be found." };
  try {
    await db.$transaction(async (tx) => {
      const saved = before ? await tx.service.update({ where: { id: before.id }, data }) : await tx.service.create({ data });
      await writeAudit(tx, {
        userId: user.id, action: before ? "price.update" : "price.add", entity: "Service", entityId: saved.id,
        details: before ? { before, after: saved } : saved,
      });
    });
  } catch (error) {
    if (isDuplicate(error)) return { error: `"${data.name}" is already on this price list.`, values: raw };
    throw error;
  }
  revalidatePath("/billing/prices");
  return { success: before ? "Saved." : `${data.name} added.`, values: before ? undefined : { department: data.department } };
}

const settingsSchema = z
  .object({
    name: text(100).min(2, "Enter the hospital's name."),
    address: text(300),
    phone: text(50),
    email: z.union([z.literal(""), z.email("Enter a valid email address, or leave it empty.").max(100)]),
    gstEnabled: z.literal("yes").optional(),
    gstin: z.string().trim().toUpperCase().regex(/^(\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z])?$/, "The GSTIN is not valid. It has 15 letters and numbers."),
    billFooter: text(200),
  })
  .refine((v) => !v.gstEnabled || v.gstin, "Enter the GSTIN to turn GST on.");

export async function saveSettings(_: BillingState, form: FormData): Promise<BillingState> {
  const user = await requireModule("billing", ["ADMIN"]);
  const parsed = settingsSchema.safeParse(Object.fromEntries(form));
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const { name, address, phone, email, gstEnabled, gstin, billFooter } = parsed.data;
  const data = {
    name, address: address || null, phone: phone || null, email: email || null, gstEnabled: Boolean(gstEnabled),
    gstin: gstin || null, billFooter: billFooter || null,
  };
  await db.$transaction(async (tx) => {
    await tx.hospitalSettings.upsert({ where: { id: 1 }, create: { id: 1, ...data }, update: data });
    await writeAudit(tx, { userId: user.id, action: "settings.update", entity: "HospitalSettings", entityId: "1", details: data });
  });
  revalidatePath("/", "layout");
  return { success: "Saved. Bills already made are not changed." };
}
