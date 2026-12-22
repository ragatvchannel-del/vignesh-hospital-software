import "server-only";
import type { Prisma } from "@/generated/prisma/client";
import type { LabOrderStatus } from "@/generated/prisma/enums";
import { addDays, startOfDay, today } from "@/lib/dates";
import { db } from "@/lib/db";

export const ORDERS_SHOWN = 200;

const orderRow = {
  id: true, number: true, status: true, createdAt: true, collectedAt: true, reportedAt: true, note: true,
  patient: { select: { id: true, name: true, number: true, phone: true } },
  doctor: { select: { name: true } },
  items: { select: { name: true }, orderBy: { position: "asc" } },
  bill: { select: { id: true, totalPaise: true, paidPaise: true, cancelledAt: true } },
} satisfies Prisma.LabOrderSelect;
export type OrderRow = Prisma.LabOrderGetPayload<{ select: typeof orderRow }>;

/** Name, phone, VH number or LAB number. */
function matching(query: string): Prisma.LabOrderWhereInput {
  const words = query.trim();
  if (!words) return {};
  const digits = words.replace(/^(lab|vh)-?/i, "");
  const or: Prisma.LabOrderWhereInput[] = [{ patient: { name: { contains: words, mode: "insensitive" } } }];
  if (/^\d{1,10}$/.test(digits)) {
    or.push({ number: Number(digits) }, { patient: { number: Number(digits) } }, { patient: { phone: { contains: digits } } });
  }
  return { OR: or };
}

export function listOrders({ status, query = "" }: { status?: LabOrderStatus; query?: string }) {
  // Work still to do is shown oldest first, so nobody waits too long.
  const waiting = status === "ORDERED" || status === "COLLECTED";
  return db.labOrder.findMany({
    where: { ...(status && { status }), ...matching(query) },
    select: orderRow,
    orderBy: { createdAt: waiting && !query ? "asc" : "desc" },
    take: ORDERS_SHOWN,
  });
}

export async function labCounts() {
  const [groups, reportedToday] = await Promise.all([
    db.labOrder.groupBy({ by: ["status"], where: { status: { in: ["ORDERED", "COLLECTED"] } }, _count: true }),
    db.labOrder.count({
      where: { status: "REPORTED", reportedAt: { gte: startOfDay(today()), lt: startOfDay(addDays(today(), 1)) } },
    }),
  ]);
  const count = (status: LabOrderStatus) => groups.find((group) => group.status === status)?._count ?? 0;
  return { toCollect: count("ORDERED"), toReport: count("COLLECTED"), reportedToday };
}

const fullOrder = {
  patient: true,
  doctor: { select: { name: true, speciality: true } },
  orderedBy: { select: { name: true } },
  collectedBy: { select: { name: true } },
  reportedBy: { select: { name: true } },
  appointment: { select: { id: true, token: true, date: true } },
  bill: { select: { id: true, financialYear: true, serial: true, totalPaise: true, paidPaise: true, cancelledAt: true } },
  items: {
    orderBy: { position: "asc" },
    include: { results: { orderBy: { position: "asc" } } },
  },
} satisfies Prisma.LabOrderInclude;
export type FullOrder = Prisma.LabOrderGetPayload<{ include: typeof fullOrder }>;

export const getOrder = (id: string) => db.labOrder.findUnique({ where: { id }, include: fullOrder });

/** Only finished reports can be opened by link. */
export const reportByCode = (code: string) =>
  code.length > 10 ? db.labOrder.findFirst({ where: { code, status: "REPORTED" }, include: fullOrder }) : Promise.resolve(null);

export const ordersFor = (where: { patientId: string } | { appointmentId: string }) =>
  db.labOrder.findMany({ where, select: orderRow, orderBy: { createdAt: "desc" }, take: 50 });

export const listTests = () =>
  db.labTest.findMany({
    select: {
      id: true, sample: true, method: true,
      service: { select: { name: true, pricePaise: true, active: true } },
      _count: { select: { parameters: true } },
    },
    orderBy: { service: { name: "asc" } },
  });

/** Tests that can be ordered now. */
export const orderableTests = () =>
  db.labTest.findMany({
    where: { service: { active: true }, parameters: { some: {} } },
    select: { id: true, sample: true, service: { select: { name: true, pricePaise: true } } },
    orderBy: { service: { name: "asc" } },
  });

export const getTest = (id: string) =>
  db.labTest.findUnique({
    where: { id },
    include: { service: true, parameters: { orderBy: { position: "asc" } } },
  });
