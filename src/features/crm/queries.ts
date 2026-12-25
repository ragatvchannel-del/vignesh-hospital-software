import "server-only";
import type { Prisma } from "@/generated/prisma/client";
import type { EnquiryStatus } from "@/generated/prisma/enums";
import { getSettings } from "@/features/billing/queries";
import { addDays, dayToDb, startOfDay, today } from "@/lib/dates";
import { db } from "@/lib/db";
import { OPEN_STATUSES, SOURCES, TEMPLATE_KEYS, TEMPLATES, type TemplateKey } from "./rules";

export const LIST_SHOWN = 200;

/** The saved wording of each message, or the built-in one. */
export async function getTemplates() {
  const saved = await db.messageTemplate.findMany();
  return Object.fromEntries(
    TEMPLATE_KEYS.map((key) => [key, saved.find((row) => row.key === key)?.body ?? TEMPLATES[key].body]),
  ) as Record<TemplateKey, string>;
}

/** Values every message can use. */
export async function hospitalValues() {
  const settings = await getSettings();
  return { hospital: settings.name, phone: settings.phone ?? "the hospital" };
}

const monthStart = () => startOfDay(`${today().slice(0, 8)}01`);

export async function crmOverview() {
  const now = dayToDb(today());
  const [byStatus, thisMonth, convertedThisMonth, bySource, overdue, dueToday] = await Promise.all([
    db.enquiry.groupBy({ by: ["status"], _count: true }),
    db.enquiry.count({ where: { createdAt: { gte: monthStart() } } }),
    db.enquiry.count({ where: { createdAt: { gte: monthStart() }, status: "CONVERTED" } }),
    db.enquiry.groupBy({ by: ["source"], where: { createdAt: { gte: monthStart() } }, _count: true }),
    db.followUp.count({ where: { status: "OPEN", dueDate: { lt: now } } }),
    db.followUp.count({ where: { status: "OPEN", dueDate: now } }),
  ]);
  const count = (status: EnquiryStatus) => byStatus.find((row) => row.status === status)?._count ?? 0;
  return {
    pipeline: { NEW: count("NEW"), CONTACTED: count("CONTACTED"), INTERESTED: count("INTERESTED"), CONVERTED: count("CONVERTED"), LOST: count("LOST") },
    open: OPEN_STATUSES.reduce((sum, status) => sum + count(status), 0),
    thisMonth,
    convertedThisMonth,
    sources: SOURCES.map((source) => ({ source, count: bySource.find((row) => row.source === source)?._count ?? 0 }))
      .filter((row) => row.count > 0)
      .sort((a, b) => b.count - a.count),
    overdue,
    dueToday,
  };
}

const enquiryRow = {
  id: true, number: true, name: true, phone: true, source: true, interest: true, status: true, createdAt: true,
  assignedTo: { select: { name: true } },
  followUps: { where: { status: "OPEN" }, orderBy: { dueDate: "asc" }, take: 1, select: { dueDate: true } },
} satisfies Prisma.EnquirySelect;
export type EnquiryRow = Prisma.EnquiryGetPayload<{ select: typeof enquiryRow }>;

export function listEnquiries({ status, query, assignedToId }: { status?: EnquiryStatus | "OPEN"; query: string; assignedToId?: string }) {
  const digits = query.replace(/[\s+-]/g, "");
  const number = /^eq[\s-]*0*(\d{1,9})$/i.exec(query);
  return db.enquiry.findMany({
    where: {
      ...(status === "OPEN" ? { status: { in: OPEN_STATUSES } } : status ? { status } : {}),
      ...(assignedToId && { assignedToId }),
      ...(query && {
        OR: [
          { name: { contains: query, mode: "insensitive" } },
          ...(/^\d{4,13}$/.test(digits) ? [{ phone: { contains: digits.slice(-10) } }] : []),
          ...(number ? [{ number: Number(number[1]) }] : []),
        ],
      }),
    },
    select: enquiryRow,
    orderBy: { createdAt: "desc" },
    take: LIST_SHOWN,
  });
}

const followUpRow = {
  id: true, dueDate: true, purpose: true, note: true, status: true, outcome: true, doneAt: true,
  enquiry: { select: { id: true, number: true, name: true, phone: true, status: true } },
  patient: { select: { id: true, number: true, name: true, phone: true, noMessages: true } },
  assignedTo: { select: { id: true, name: true } },
  doneBy: { select: { name: true } },
} satisfies Prisma.FollowUpSelect;
export type FollowUpRow = Prisma.FollowUpGetPayload<{ select: typeof followUpRow }>;

export function openFollowUps({ from, until, assignedToId }: { from?: string; until: string; assignedToId?: string }) {
  return db.followUp.findMany({
    where: { status: "OPEN", dueDate: { lte: dayToDb(until), ...(from && { gte: dayToDb(from) }) }, ...(assignedToId && { assignedToId }) },
    select: followUpRow,
    orderBy: [{ dueDate: "asc" }, { createdAt: "asc" }],
    take: LIST_SHOWN,
  });
}

export const recentlyDone = () =>
  db.followUp.findMany({ where: { status: { not: "OPEN" } }, select: followUpRow, orderBy: { doneAt: "desc" }, take: 30 });

export const followUpsFor = (where: { enquiryId: string } | { patientId: string }) =>
  db.followUp.findMany({ where, select: followUpRow, orderBy: [{ status: "asc" }, { dueDate: "asc" }], take: 50 });

export const activitiesFor = (where: { enquiryId: string } | { patientId: string } | { complaintId: string }) =>
  db.crmActivity.findMany({
    where,
    include: { user: { select: { name: true } } },
    orderBy: { createdAt: "desc" },
    take: 100,
  });

export const referrerChoices = () =>
  db.referrer.findMany({ where: { active: true }, select: { id: true, name: true, kind: true }, orderBy: { name: "asc" } });

/** People who can be given enquiries and follow-ups. */
export const crmStaff = () =>
  db.user.findMany({ where: { active: true, role: { in: ["ADMIN", "RECEPTION"] } }, select: { id: true, name: true }, orderBy: { name: "asc" } });

/** Appointments on a day still to come, with the last reminder sent for each. */
export function appointmentsToRemind(day: string) {
  return db.appointment.findMany({
    where: { date: dayToDb(day), status: { in: ["BOOKED", "WAITING"] } },
    select: {
      id: true, token: true, session: true, date: true,
      patient: { select: { id: true, name: true, phone: true, number: true, noMessages: true } },
      doctor: { select: { name: true } },
      crmActivities: { where: { kind: { in: ["WHATSAPP", "SMS"] } }, orderBy: { createdAt: "desc" }, take: 1, include: { user: { select: { name: true } } } },
    },
    orderBy: [{ doctor: { name: "asc" } }, { token: "asc" }],
  });
}

/** Bills with money due and a phone number, oldest first, with the last reminder for each. */
export function billsToRemind() {
  return db.bill.findMany({
    where: { cancelledAt: null, paidPaise: { lt: db.bill.fields.totalPaise }, customerPhone: { not: null } },
    select: {
      id: true, financialYear: true, serial: true, customerName: true, customerPhone: true, totalPaise: true, paidPaise: true, createdAt: true, patientId: true,
      patient: { select: { noMessages: true } },
      crmActivities: { where: { kind: { in: ["WHATSAPP", "SMS"] } }, orderBy: { createdAt: "desc" }, take: 1, include: { user: { select: { name: true } } } },
    },
    orderBy: { createdAt: "asc" },
    take: LIST_SHOWN,
  });
}

export const tomorrow = () => addDays(today(), 1);

/** Follow-ups due today or overdue, for the badge on the menu tab. */
export const dueCount = () => db.followUp.count({ where: { status: "OPEN", dueDate: { lte: dayToDb(today()) } } });

/** Follow-ups closed today, newest first, so a closed one is seen to have gone somewhere. */
export const closedToday = () =>
  db.followUp.findMany({ where: { status: { not: "OPEN" }, doneAt: { gte: startOfDay(today()) } }, select: followUpRow, orderBy: { doneAt: "desc" }, take: 50 });
