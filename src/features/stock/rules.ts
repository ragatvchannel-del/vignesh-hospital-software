import type { Role, StockMoveKind } from "@/generated/prisma/enums";
import { addDays, formatDay } from "@/lib/dates";

/** Opening stock and corrections such as breakage or write-offs. */
export const ADJUST_ROLES: Role[] = ["ADMIN", "PHARMACY"];
export const canAdjust = (role: Role) => ADJUST_ROLES.includes(role);

/** Batches expiring within this many days are listed as expiring soon. */
export const EXPIRY_WARNING_DAYS = 90;
export const MAX_QUANTITY = 1_000_000;
export const LIST_SHOWN = 300;

export const MOVE_LABELS: Record<StockMoveKind, string> = {
  RECEIVED: "Received",
  SOLD: "Sold",
  SALE_CANCELLED: "Back from a cancelled bill",
  ADJUSTED: "Adjusted",
};

/** Offered while typing a unit; any other word is fine too. */
export const UNIT_SUGGESTIONS = ["tablet", "capsule", "strip", "bottle", "vial", "ampoule", "tube", "sachet", "injection", "piece", "box", "pack"];

export function plural(count: number, unit: string) {
  if (Math.abs(count) === 1 || unit.endsWith("s")) return unit;
  return /(x|ch|sh)$/.test(unit) ? `${unit}es` : `${unit}s`;
}
export const formatQuantity = (count: number, unit: string) => `${count.toLocaleString("en-IN")} ${plural(count, unit)}`;

/**
 * Medicines show only a month and year of expiry, so a batch is kept as
 * usable until the last day of that month. "2027-05" gives "2027-05-31".
 */
export function monthToExpiry(value: string): string | null {
  const iso = /^(20\d{2})-(0[1-9]|1[0-2])$/.exec(value.trim());
  const indian = /^(0?[1-9]|1[0-2])\s*[/-]\s*(20\d{2}|\d{2})$/.exec(value.trim());
  const [year, month] = iso
    ? [Number(iso[1]), Number(iso[2])]
    : indian
      ? [Number(indian[2].length === 2 ? `20${indian[2]}` : indian[2]), Number(indian[1])]
      : [0, 0];
  if (!year) return null;
  const next = month === 12 ? `${year + 1}-01-01` : `${year}-${String(month + 1).padStart(2, "0")}-01`;
  return addDays(next, -1);
}

export const expiryToMonth = (day: string) => day.slice(0, 7);
export const formatExpiry = (day: string) => formatDay(day, { month: "short", year: "numeric" });

export type StockLevel = "OUT" | "LOW" | "OK";
export const stockLevel = (inStock: number, reorderLevel: number): StockLevel =>
  inStock <= 0 ? "OUT" : inStock <= reorderLevel ? "LOW" : "OK";
