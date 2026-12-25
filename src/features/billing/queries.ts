import "server-only";
import type { Prisma } from "@/generated/prisma/client";
import type { Role } from "@/generated/prisma/enums";
import { addDays, startOfDay } from "@/lib/dates";
import { db } from "@/lib/db";
import { ALL_METHODS, departmentsFor, isManager, METHODS } from "./rules";

type Viewer = { id: string; role: Role };
export const BILLS_SHOWN = 200;

/** Add this to every bill query, so pharmacy staff reach only pharmacy bills. */
export const billScope = (role: Role): Prisma.BillWhereInput => ({ department: { in: departmentsFor(role) } });

export const getSettings = async () =>
  (await db.hospitalSettings.findUnique({ where: { id: 1 } })) ??
  {
    id: 1, name: "Vignesh Hospital", address: null, phone: null, email: null, gstEnabled: false, gstin: null, billFooter: null,
    onlineEnabled: false, onlineFeePaise: 0, upiId: null, upiName: null, upiQrLink: null,
    autoReminders: false, autoReminderTemplate: null, autoFeedback: false, autoFeedbackTemplate: null,
  };

const billRow = {
  id: true, financialYear: true, serial: true, department: true, customerName: true, customerPhone: true,
  totalPaise: true, paidPaise: true, cancelledAt: true, createdAt: true,
} satisfies Prisma.BillSelect;
export type BillRow = Prisma.BillGetPayload<{ select: typeof billRow }>;

const list = (where: Prisma.BillWhereInput, take = BILLS_SHOWN) =>
  db.bill.findMany({ where, select: billRow, orderBy: { createdAt: "desc" }, take });

const onDay = (day: string) => ({ gte: startOfDay(day), lt: startOfDay(addDays(day, 1)) });

export const billsOn = (viewer: Viewer, day: string) => list({ AND: [billScope(viewer.role), { createdAt: onDay(day) }] });

const unpaid: Prisma.BillWhereInput = { cancelledAt: null, paidPaise: { lt: db.bill.fields.totalPaise } };
export const unpaidBills = (viewer: Viewer) => list({ AND: [billScope(viewer.role), unpaid] });

export async function unpaidTotal(viewer: Viewer) {
  const { _sum, _count } = await db.bill.aggregate({
    where: { AND: [billScope(viewer.role), unpaid] },
    _sum: { totalPaise: true, paidPaise: true },
    _count: true,
  });
  return { count: _count, paise: (_sum.totalPaise ?? 0) - (_sum.paidPaise ?? 0) };
}

export function searchBills(viewer: Viewer, query: string) {
  const number = /^(?:(\d{2}-\d{2})\/)?0*(\d{1,9})$/.exec(query);
  const patient = /^vh[\s-]*0*(\d{1,9})$/i.exec(query);
  const digits = query.replace(/[\s+-]/g, "");
  return list({
    AND: [
      billScope(viewer.role),
      {
        OR: [
          ...(number ? [{ serial: Number(number[2]), ...(number[1] && { financialYear: number[1] }) }] : []),
          ...(patient ? [{ patient: { number: Number(patient[1]) } }] : []),
          ...(/^\d{4,13}$/.test(digits) ? [{ customerPhone: { contains: digits.slice(-10) } }] : []),
          { customerName: { contains: query, mode: "insensitive" } },
        ],
      },
    ],
  });
}

export const billsFor = (viewer: Viewer, where: { patientId: string } | { appointmentId: string }) =>
  list({ AND: [billScope(viewer.role), where] }, 50);

/**
 * Money taken in a day, less refunds. Managers see everyone's; others see what
 * they took themselves, which is what they hand over at closing time.
 */
export async function collectionOn(viewer: Viewer, day: string) {
  const everyone = isManager(viewer.role);
  const rows = await db.payment.groupBy({
    by: ["method", "kind"],
    where: { createdAt: onDay(day), ...(!everyone && { takenById: viewer.id }) },
    _sum: { amountPaise: true },
  });
  const byMethod = ALL_METHODS.map((method) => ({
    method,
    paise: rows
      .filter((row) => row.method === method)
      .reduce((sum, row) => sum + (row.kind === "REFUND" ? -1 : 1) * (row._sum.amountPaise ?? 0), 0),
  })).filter((row) => METHODS.includes(row.method) || row.paise !== 0);
  return { everyone, byMethod, total: byMethod.reduce((sum, row) => sum + row.paise, 0) };
}
