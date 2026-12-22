import "server-only";
import type { Role } from "@/generated/prisma/enums";
import { addDays, dbToDay } from "@/lib/dates";
import { db } from "@/lib/db";
import { LIVE_STATUSES } from "./autopay-rules";
import { planProgress } from "./emi";
import { billScope } from "./queries";

/** Every plan the viewer can reach, with its progress worked out from the bill. */
export async function listEmiPlans(role: Role, day: string, stopped = false) {
  const plans = await db.emiPlan.findMany({
    where: { bill: billScope(role), cancelledAt: stopped ? { not: null } : null },
    include: {
      instalments: true,
      mandates: { where: { status: { in: LIVE_STATUSES } }, select: { status: true } },
      bill: { select: { id: true, financialYear: true, serial: true, customerName: true, customerPhone: true, department: true, totalPaise: true, paidPaise: true } },
    },
    orderBy: { createdAt: "desc" },
    take: stopped ? 100 : undefined,
  });
  return plans.map((plan) => ({
    plan,
    progress: planProgress(plan, plan.bill.paidPaise, plan.instalments.map((row) => ({ ...row, dueOn: dbToDay(row.dueOn) })), day),
  }));
}
export type EmiRow = Awaited<ReturnType<typeof listEmiPlans>>[number];

export function emiTotals(rows: EmiRow[], day: string) {
  const weekEnd = addDays(day, 7);
  const open = rows.filter((row) => !row.progress.complete);
  const dueSoon = open.flatMap((row) => row.progress.rows.filter((r) => r.owingPaise > 0 && r.dueOn >= day && r.dueOn <= weekEnd));
  return {
    activeCount: open.length,
    outstandingPaise: open.reduce((sum, row) => sum + row.progress.remainingPaise, 0),
    overdueCount: open.filter((row) => row.progress.overduePaise > 0).length,
    overduePaise: open.reduce((sum, row) => sum + row.progress.overduePaise, 0),
    dueSoonCount: dueSoon.length,
    dueSoonPaise: dueSoon.reduce((sum, row) => sum + row.owingPaise, 0),
  };
}
