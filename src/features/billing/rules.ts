import type { Department, PaymentMethod, Role } from "@/generated/prisma/enums";

export const DEPARTMENT_LABELS: Record<Department, string> = {
  CONSULTATION: "Consultation",
  LAB: "Lab",
  PHARMACY: "Pharmacy",
  PROCEDURE: "Procedure",
  OTHER: "Other",
};
export const DEPARTMENTS = Object.keys(DEPARTMENT_LABELS) as Department[];

export const METHOD_LABELS: Record<PaymentMethod, string> = { CASH: "Cash", UPI: "UPI", CARD: "Card", ONLINE: "Online payment" };
/** What staff can take at the counter. Online payments come only from the payment gateway. */
export const METHODS: PaymentMethod[] = ["CASH", "UPI", "CARD"];
export const ALL_METHODS = Object.keys(METHOD_LABELS) as PaymentMethod[];

/** Pharmacy and lab staff work only with their own bills and prices. */
export const departmentsFor = (role: Role): Department[] =>
  role === "PHARMACY" ? ["PHARMACY"] : role === "LAB" ? ["LAB"] : DEPARTMENTS;

/** Discounts, cancelling, and lines that are not on the price list. */
export const MANAGER_ROLES: Role[] = ["ADMIN", "ACCOUNTS"];
export const isManager = (role: Role) => MANAGER_ROLES.includes(role);

export const PRICE_ROLES: Role[] = ["ADMIN", "ACCOUNTS", "PHARMACY", "LAB"];

export const billNumber = (bill: { financialYear: string; serial: number }) =>
  `${bill.financialYear}/${String(bill.serial).padStart(6, "0")}`;

/** India's financial year, April to March: "2026-12-19" is in "26-27". */
export function financialYearOf(day: string) {
  const start = Number(day.slice(0, 4)) - (Number(day.slice(5, 7)) < 4 ? 1 : 0);
  return `${String(start % 100).padStart(2, "0")}-${String((start + 1) % 100).padStart(2, "0")}`;
}
