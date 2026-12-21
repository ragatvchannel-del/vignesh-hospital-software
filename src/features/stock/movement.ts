import "server-only";
import type { Prisma } from "@/generated/prisma/client";
import { dayToDb, today } from "@/lib/dates";
import { formatQuantity } from "./rules";

/** Thrown inside a transaction so the whole bill is rolled back. */
export class StockShortage extends Error {}

/**
 * Takes billed pharmacy items out of stock, oldest expiry first. Expired
 * batches are never sold. Items not linked to stock are left alone.
 */
export async function takeFromStock(
  tx: Prisma.TransactionClient,
  sale: { billId: string; userId: string; lines: { serviceId: string | null; quantity: number }[] },
) {
  const wanted = new Map<string, number>();
  for (const line of sale.lines) {
    if (line.serviceId) wanted.set(line.serviceId, (wanted.get(line.serviceId) ?? 0) + line.quantity);
  }
  if (wanted.size === 0) return;
  const items = await tx.stockItem.findMany({
    where: { serviceId: { in: [...wanted.keys()] } },
    select: { id: true, name: true, unit: true, serviceId: true },
  });
  if (items.length === 0) return;

  // Lock the batches so two counters cannot sell the same last strip.
  const itemIds = items.map((item) => item.id);
  await tx.$queryRaw`SELECT "id" FROM "StockBatch" WHERE "itemId" = ANY(${itemIds}) FOR UPDATE`;
  const batches = await tx.stockBatch.findMany({
    where: { itemId: { in: itemIds }, quantity: { gt: 0 }, expiry: { gte: dayToDb(today()) } },
    orderBy: [{ expiry: "asc" }, { createdAt: "asc" }],
    select: { id: true, itemId: true, quantity: true },
  });

  for (const item of items) {
    let needed = wanted.get(item.serviceId!) ?? 0;
    const usable = batches.filter((batch) => batch.itemId === item.id);
    const available = usable.reduce((sum, batch) => sum + batch.quantity, 0);
    if (available < needed) {
      throw new StockShortage(
        available === 0
          ? `${item.name} is out of stock.`
          : `Only ${formatQuantity(available, item.unit)} of ${item.name} ${available === 1 ? "is" : "are"} in stock.`,
      );
    }
    for (const batch of usable) {
      if (needed === 0) break;
      const taken = Math.min(needed, batch.quantity);
      needed -= taken;
      await tx.stockBatch.update({ where: { id: batch.id }, data: { quantity: { decrement: taken } } });
      await tx.stockMove.create({
        data: { batchId: batch.id, kind: "SOLD", quantity: -taken, billId: sale.billId, userId: sale.userId },
      });
    }
  }
}

/** Puts back everything a cancelled bill took out of stock. Returns units returned. */
export async function returnToStock(tx: Prisma.TransactionClient, billId: string, userId: string) {
  const net = await tx.stockMove.groupBy({ by: ["batchId"], where: { billId }, _sum: { quantity: true } });
  let returned = 0;
  for (const row of net) {
    const out = -(row._sum.quantity ?? 0);
    if (out <= 0) continue;
    returned += out;
    await tx.stockBatch.update({ where: { id: row.batchId }, data: { quantity: { increment: out } } });
    await tx.stockMove.create({ data: { batchId: row.batchId, kind: "SALE_CANCELLED", quantity: out, billId, userId } });
  }
  return returned;
}
