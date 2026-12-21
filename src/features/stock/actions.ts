"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { Prisma } from "@/generated/prisma/client";
import { MAX_BILL_PAISE, parseMoney } from "@/features/billing/money";
import { writeAudit } from "@/lib/audit";
import { dayToDb, isDay, today } from "@/lib/dates";
import { db } from "@/lib/db";
import { requireModule } from "@/lib/session";
import { ADJUST_ROLES, formatQuantity, MAX_QUANTITY, monthToExpiry } from "./rules";

export type StockState = { error?: string; success?: string; values?: Record<string, string> } | undefined;

const id = z.string().min(1).max(50);
const text = (max: number) => z.string().trim().max(max, `Keep this under ${max} characters.`);
const isDuplicate = (error: unknown) => error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002";

const quantity = (message: string) =>
  z.string().trim().regex(/^\d{1,7}$/, message).transform(Number).refine((n) => n >= 1 && n <= MAX_QUANTITY, message);
const cost = z.string().transform((value, ctx) => {
  const paise = parseMoney(value);
  if (paise === null || paise > MAX_BILL_PAISE) ctx.addIssue({ code: "custom", message: "Enter the cost of one unit, such as 2.50." });
  return paise ?? 0;
});
const expiry = z.string().transform((value, ctx) => {
  const day = monthToExpiry(value);
  if (!day) ctx.addIssue({ code: "custom", message: "Enter the expiry month, such as 05/2027." });
  return day ?? "";
});
const batchNumber = z.string().trim().toUpperCase().min(1, "Enter the batch number.").max(40, "The batch number is too long.");

/* Suppliers */

const supplierSchema = z.object({
  name: text(120).min(2, "Enter the supplier's name."),
  phone: text(50),
  gstin: z.string().trim().toUpperCase().regex(/^(\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z])?$/, "The GSTIN is not valid. It has 15 letters and numbers."),
  address: text(300),
  active: z.enum(["true", "false"]).default("true"),
});

export async function saveSupplier(_: StockState, form: FormData): Promise<StockState> {
  const user = await requireModule("stock");
  const raw = Object.fromEntries(form) as Record<string, string>;
  const parsed = supplierSchema.safeParse(raw);
  if (!parsed.success) return { error: parsed.error.issues[0].message, values: raw };
  const { name, phone, gstin, address, active } = parsed.data;
  const data = { name, phone: phone || null, gstin: gstin || null, address: address || null, active: active === "true" };
  const before = raw.id ? await db.supplier.findUnique({ where: { id: raw.id } }) : null;
  if (raw.id && !before) return { error: "This supplier could not be found." };
  try {
    await db.$transaction(async (tx) => {
      const saved = before ? await tx.supplier.update({ where: { id: before.id }, data }) : await tx.supplier.create({ data });
      await writeAudit(tx, {
        userId: user.id, action: before ? "supplier.update" : "supplier.add", entity: "Supplier", entityId: saved.id,
        details: before ? { before, after: saved } : saved,
      });
    });
  } catch (error) {
    if (isDuplicate(error)) return { error: `A supplier named "${name}" already exists.`, values: raw };
    throw error;
  }
  revalidatePath("/stock", "layout");
  return before ? { success: "Saved." } : { success: `${name} added.` };
}

/* Items */

const itemSchema = z.object({
  name: text(120).min(2, "Enter the item's name."),
  unit: z.string().trim().toLowerCase().min(1, "Enter how it is counted, such as tablet.").max(30, "Keep the unit short, such as tablet."),
  reorderLevel: z.string().trim().regex(/^\d{1,7}$/, "Enter the reorder level as a whole number, or 0.").transform(Number),
  serviceId: z.string().max(50),
  active: z.enum(["true", "false"]).default("true"),
});

export async function saveItem(_: StockState, form: FormData): Promise<StockState> {
  const user = await requireModule("stock");
  const raw = Object.fromEntries(form) as Record<string, string>;
  const parsed = itemSchema.safeParse(raw);
  if (!parsed.success) return { error: parsed.error.issues[0].message, values: raw };
  const { serviceId, active, ...rest } = parsed.data;
  const before = raw.id ? await db.stockItem.findUnique({ where: { id: raw.id } }) : null;
  if (raw.id && !before) return { error: "This item could not be found." };

  if (serviceId) {
    const service = await db.service.findFirst({
      where: { id: serviceId, department: "PHARMACY" },
      select: { name: true, stockItem: { select: { id: true, name: true } } },
    });
    if (!service) return { error: "Choose a pharmacy price from the list.", values: raw };
    if (service.stockItem && service.stockItem.id !== before?.id) {
      return { error: `The price "${service.name}" is already linked to ${service.stockItem.name}.`, values: raw };
    }
  }
  const data = { ...rest, serviceId: serviceId || null, active: active === "true" };
  let savedId: string;
  try {
    savedId = await db.$transaction(async (tx) => {
      const saved = before ? await tx.stockItem.update({ where: { id: before.id }, data }) : await tx.stockItem.create({ data });
      await writeAudit(tx, {
        userId: user.id, action: before ? "stockItem.update" : "stockItem.add", entity: "StockItem", entityId: saved.id,
        details: before ? { before, after: saved } : saved,
      });
      return saved.id;
    });
  } catch (error) {
    if (isDuplicate(error)) return { error: `An item named "${data.name}" already exists.`, values: raw };
    throw error;
  }
  revalidatePath("/stock", "layout");
  if (!before) redirect(`/stock/items/${savedId}`);
  return { success: "Saved." };
}

/* Purchase entry */

const purchaseSchema = z.object({
  supplierId: id,
  invoiceNumber: z.string().trim().toUpperCase().min(1, "Enter the invoice number.").max(40, "The invoice number is too long."),
  invoiceDate: z.string().refine(isDay, "Enter the invoice date."),
  notes: text(300),
  lines: z
    .array(z.object({ itemId: id, batchNumber, expiry, quantity: quantity("Enter each quantity as a whole number of units."), cost }))
    .min(1, "Add at least one item.")
    .max(150, "An invoice can have at most 150 lines."),
});
export type PurchaseDraft = z.input<typeof purchaseSchema>;

export async function createPurchase(_: StockState, form: FormData): Promise<StockState> {
  const user = await requireModule("stock");
  let draft: unknown;
  try {
    draft = JSON.parse(String(form.get("draft")));
  } catch {
    return { error: "The invoice could not be read. Reload the page and try again." };
  }
  const parsed = purchaseSchema.safeParse(draft);
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const input = parsed.data;
  const now = today();
  if (input.invoiceDate > now) return { error: "The invoice date cannot be in the future." };

  const supplier = await db.supplier.findFirst({ where: { id: input.supplierId, active: true }, select: { id: true, name: true } });
  if (!supplier) return { error: "Choose a supplier from the list." };
  const items = await db.stockItem.findMany({
    where: { id: { in: input.lines.map((line) => line.itemId) }, active: true },
    select: { id: true, name: true },
  });
  for (const line of input.lines) {
    const item = items.find((candidate) => candidate.id === line.itemId);
    if (!item) return { error: "An item on this invoice is no longer in use. Remove it and try again." };
    if (line.expiry < now) return { error: `Batch ${line.batchNumber} of ${item.name} has already expired.` };
  }
  const totalPaise = input.lines.reduce((sum, line) => sum + line.quantity * line.cost, 0);
  if (totalPaise > MAX_BILL_PAISE) return { error: "The invoice total is too large." };

  let purchaseId: string;
  try {
    purchaseId = await db.$transaction(async (tx) => {
      const saved = await tx.purchase.create({
        data: {
          supplierId: supplier.id, invoiceNumber: input.invoiceNumber, invoiceDate: dayToDb(input.invoiceDate),
          totalPaise, notes: input.notes || null, madeById: user.id,
          batches: {
            create: input.lines.map((line, position) => ({
              itemId: line.itemId, position, batchNumber: line.batchNumber, expiry: dayToDb(line.expiry),
              receivedQty: line.quantity, quantity: line.quantity, costPaise: line.cost,
              moves: { create: { kind: "RECEIVED", quantity: line.quantity, userId: user.id } },
            })),
          },
        },
      });
      await writeAudit(tx, {
        userId: user.id, action: "purchase.create", entity: "Purchase", entityId: saved.id,
        details: { supplier: supplier.name, invoiceNumber: input.invoiceNumber, totalPaise, lines: input.lines.length },
      });
      return saved.id;
    });
  } catch (error) {
    if (isDuplicate(error)) return { error: `Invoice ${input.invoiceNumber} from ${supplier.name} is already entered.` };
    throw error;
  }
  revalidatePath("/stock", "layout");
  redirect(`/stock/purchases/${purchaseId}`);
}

/* Opening stock and corrections */

const openingSchema = z.object({ itemId: id, batchNumber, expiry, quantity: quantity("Enter the quantity as a whole number of units."), cost });

/** Stock that was already on the shelf before the software was used. */
export async function addOpeningStock(_: StockState, form: FormData): Promise<StockState> {
  const user = await requireModule("stock", ADJUST_ROLES);
  const raw = Object.fromEntries(form) as Record<string, string>;
  const parsed = openingSchema.safeParse(raw);
  if (!parsed.success) return { error: parsed.error.issues[0].message, values: raw };
  const input = parsed.data;
  if (input.expiry < today()) return { error: "This batch has already expired.", values: raw };
  const item = await db.stockItem.findUnique({ where: { id: input.itemId }, select: { id: true, name: true, unit: true } });
  if (!item) return { error: "This item could not be found." };
  await db.$transaction(async (tx) => {
    const batch = await tx.stockBatch.create({
      data: {
        itemId: item.id, batchNumber: input.batchNumber, expiry: dayToDb(input.expiry),
        receivedQty: input.quantity, quantity: input.quantity, costPaise: input.cost,
        moves: { create: { kind: "ADJUSTED", quantity: input.quantity, reason: "Opening stock", userId: user.id } },
      },
    });
    await writeAudit(tx, {
      userId: user.id, action: "stock.opening", entity: "StockBatch", entityId: batch.id,
      details: { item: item.name, batchNumber: input.batchNumber, quantity: input.quantity, costPaise: input.cost },
    });
  });
  revalidatePath("/stock", "layout");
  return { success: `${formatQuantity(input.quantity, item.unit)} added in batch ${input.batchNumber}.` };
}

const adjustSchema = z.object({
  batchId: id,
  direction: z.enum(["remove", "add"]),
  quantity: quantity("Enter the quantity as a whole number of units."),
  reason: z.string().trim().min(3, "Enter the reason, such as expired or damaged.").max(200),
});

export async function adjustStock(_: StockState, form: FormData): Promise<StockState> {
  const user = await requireModule("stock", ADJUST_ROLES);
  const raw = Object.fromEntries(form) as Record<string, string>;
  const parsed = adjustSchema.safeParse(raw);
  if (!parsed.success) return { error: parsed.error.issues[0].message, values: raw };
  const { batchId, direction, reason } = parsed.data;
  const change = direction === "remove" ? -parsed.data.quantity : parsed.data.quantity;
  const result = await db.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT "id" FROM "StockBatch" WHERE "id" = ${batchId} FOR UPDATE`;
    const batch = await tx.stockBatch.findUnique({ where: { id: batchId }, include: { item: { select: { name: true, unit: true } } } });
    if (!batch) return { error: "This batch could not be found." };
    if (batch.quantity + change < 0) {
      return { error: `Batch ${batch.batchNumber} has only ${formatQuantity(batch.quantity, batch.item.unit)} left.`, values: raw };
    }
    await tx.stockBatch.update({ where: { id: batch.id }, data: { quantity: { increment: change } } });
    await tx.stockMove.create({ data: { batchId: batch.id, kind: "ADJUSTED", quantity: change, reason, userId: user.id } });
    await writeAudit(tx, {
      userId: user.id, action: "stock.adjust", entity: "StockBatch", entityId: batch.id,
      details: { item: batch.item.name, batchNumber: batch.batchNumber, change, reason, left: batch.quantity + change },
    });
    return { success: `${direction === "remove" ? "Removed" : "Added"} ${formatQuantity(Math.abs(change), batch.item.unit)}. ${formatQuantity(batch.quantity + change, batch.item.unit)} left in batch ${batch.batchNumber}.` };
  });
  revalidatePath("/stock", "layout");
  return result;
}
