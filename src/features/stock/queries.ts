import "server-only";
import type { Prisma } from "@/generated/prisma/client";
import { addDays, dayToDb, today } from "@/lib/dates";
import { db } from "@/lib/db";
import { EXPIRY_WARNING_DAYS, LIST_SHOWN, stockLevel, type StockLevel } from "./rules";

export type ItemRow = {
  id: string;
  name: string;
  unit: string;
  reorderLevel: number;
  active: boolean;
  priceName: string | null;
  pricePaise: number | null;
  /** Units in batches that have not expired. */
  inStock: number;
  expiredQty: number;
  nextExpiry: Date | null;
  valuePaise: number;
  level: StockLevel;
};

/** Every item with its totals, worked out from the batches that still hold units. */
export async function stockItems(query = ""): Promise<ItemRow[]> {
  const words = query.split(/\s+/).filter(Boolean).slice(0, 5);
  const now = dayToDb(today());
  const items = await db.stockItem.findMany({
    where: { AND: words.map((word) => ({ name: { contains: word, mode: "insensitive" as const } })) },
    select: {
      id: true, name: true, unit: true, reorderLevel: true, active: true,
      service: { select: { name: true, pricePaise: true } },
      batches: { where: { quantity: { gt: 0 } }, select: { quantity: true, expiry: true, costPaise: true }, orderBy: { expiry: "asc" } },
    },
    orderBy: [{ active: "desc" }, { name: "asc" }],
  });
  return items.map(({ batches, service, ...item }) => {
    const usable = batches.filter((batch) => batch.expiry >= now);
    const inStock = usable.reduce((sum, batch) => sum + batch.quantity, 0);
    return {
      ...item,
      priceName: service?.name ?? null,
      pricePaise: service?.pricePaise ?? null,
      inStock,
      expiredQty: batches.reduce((sum, batch) => sum + batch.quantity, 0) - inStock,
      nextExpiry: usable[0]?.expiry ?? null,
      valuePaise: usable.reduce((sum, batch) => sum + batch.quantity * batch.costPaise, 0),
      level: stockLevel(inStock, item.reorderLevel),
    };
  });
}

const batchRow = {
  id: true, batchNumber: true, expiry: true, quantity: true, costPaise: true,
  item: { select: { id: true, name: true, unit: true } },
  purchase: { select: { id: true, invoiceNumber: true, supplier: { select: { name: true } } } },
} satisfies Prisma.StockBatchSelect;
export type BatchRow = Prisma.StockBatchGetPayload<{ select: typeof batchRow }>;

/** Batches with units left that expire within the warning window. */
export const expiringBatches = () =>
  db.stockBatch.findMany({
    where: { quantity: { gt: 0 }, expiry: { gte: dayToDb(today()), lte: dayToDb(addDays(today(), EXPIRY_WARNING_DAYS)) } },
    select: batchRow,
    orderBy: [{ expiry: "asc" }, { item: { name: "asc" } }],
    take: LIST_SHOWN,
  });

/** Batches past expiry that still hold units, waiting to be written off. */
export const expiredBatches = () =>
  db.stockBatch.findMany({
    where: { quantity: { gt: 0 }, expiry: { lt: dayToDb(today()) } },
    select: batchRow,
    orderBy: [{ expiry: "asc" }, { item: { name: "asc" } }],
    take: LIST_SHOWN,
  });

/** Counts for the overview and the dashboard. */
export async function stockAlerts() {
  const [items, expiring, expired] = await Promise.all([
    stockItems(),
    db.stockBatch.count({
      where: { quantity: { gt: 0 }, expiry: { gte: dayToDb(today()), lte: dayToDb(addDays(today(), EXPIRY_WARNING_DAYS)) } },
    }),
    db.stockBatch.count({ where: { quantity: { gt: 0 }, expiry: { lt: dayToDb(today()) } } }),
  ]);
  const active = items.filter((item) => item.active);
  return {
    items: active.length,
    out: active.filter((item) => item.level === "OUT").length,
    low: active.filter((item) => item.level === "LOW").length,
    expiring,
    expired,
    valuePaise: items.reduce((sum, item) => sum + item.valuePaise, 0),
  };
}

/** Pharmacy prices an item can be linked to, with the item already using each. */
export async function pharmacyPrices() {
  const services = await db.service.findMany({
    where: { department: "PHARMACY", active: true },
    select: { id: true, name: true, pricePaise: true, stockItem: { select: { id: true } } },
    orderBy: { name: "asc" },
  });
  return services.map(({ stockItem, ...service }) => ({ ...service, linkedTo: stockItem?.id ?? null }));
}

const purchaseRow = {
  id: true, invoiceNumber: true, invoiceDate: true, totalPaise: true, createdAt: true,
  supplier: { select: { name: true } },
  madeBy: { select: { name: true } },
  _count: { select: { batches: true } },
} satisfies Prisma.PurchaseSelect;
export type PurchaseRow = Prisma.PurchaseGetPayload<{ select: typeof purchaseRow }>;

export function listPurchases(query: string, supplierId?: string) {
  return db.purchase.findMany({
    where: {
      ...(supplierId && { supplierId }),
      ...(query && {
        OR: [
          { invoiceNumber: { contains: query, mode: "insensitive" } },
          { supplier: { name: { contains: query, mode: "insensitive" } } },
        ],
      }),
    },
    select: purchaseRow,
    orderBy: { createdAt: "desc" },
    take: LIST_SHOWN,
  });
}
