import "server-only";
import { monthOf } from "@/features/attendance/rules";
import { addDays, dayToDb, dbToDay, startOfDay, toDay, today } from "@/lib/dates";
import { db } from "@/lib/db";
import { ratingSummary } from "./outreach";
import { INTEREST_LABELS, SOURCE_LABELS } from "./rules";

export const nextMonth = (month: string) => addDays(`${month}-28`, 4).slice(0, 7);
export const lastMonths = (month: string, count: number) => {
  const months = [month];
  while (months.length < count) months.unshift(addDays(`${months[0]}-01`, -1).slice(0, 7));
  return months;
};

/** Every enquiry made in a month, for the report and its download. */
export const enquiriesOf = (month: string) =>
  db.enquiry.findMany({
    where: { createdAt: { gte: startOfDay(`${month}-01`), lt: startOfDay(`${nextMonth(month)}-01`) } },
    select: {
      number: true, name: true, phone: true, source: true, interest: true, status: true, lostReason: true, createdAt: true,
      assignedTo: { select: { name: true } }, referrer: { select: { name: true } },
    },
    orderBy: { number: "asc" },
  });

type Row = { label: string; total: number; converted: number; lost: number };

function group<T extends { status: string }>(rows: T[], labelOf: (row: T) => string): Row[] {
  const groups = new Map<string, Row>();
  for (const row of rows) {
    const label = labelOf(row);
    const entry = groups.get(label) ?? { label, total: 0, converted: 0, lost: 0 };
    entry.total += 1;
    if (row.status === "CONVERTED") entry.converted += 1;
    if (row.status === "LOST") entry.lost += 1;
    groups.set(label, entry);
  }
  return [...groups.values()].sort((a, b) => b.total - a.total || a.label.localeCompare(b.label));
}

export async function crmReport(month: string) {
  const months = lastMonths(month, 6);
  const from = `${month}-01`;
  const until = `${nextMonth(month)}-01`;
  const during = { gte: startOfDay(from), lt: startOfDay(until) };
  const now = today();
  const [enquiries, recent, followUps, messages, visits, rating, opened, solved] = await Promise.all([
    enquiriesOf(month),
    db.enquiry.findMany({ where: { createdAt: { gte: startOfDay(`${months[0]}-01`), lt: during.lt } }, select: { createdAt: true, status: true } }),
    db.followUp.findMany({ where: { status: "DONE", doneAt: during }, select: { dueDate: true, doneAt: true, doneBy: { select: { name: true } } } }),
    db.crmActivity.groupBy({ by: ["kind"], where: { createdAt: during, kind: { in: ["CALL", "WHATSAPP", "SMS"] } }, _count: true }),
    db.appointment.groupBy({
      by: ["status"], _count: true,
      where: { date: { gte: dayToDb(from), lt: dayToDb(until < now ? until : now) }, status: { not: "CANCELLED" } },
    }),
    ratingSummary(from, until),
    db.complaint.count({ where: { createdAt: during } }),
    db.complaint.count({ where: { resolvedAt: during } }),
  ]);

  const reasons = new Map<string, { label: string; count: number }>();
  for (const { status, lostReason } of enquiries) {
    if (status !== "LOST" || !lostReason) continue;
    const key = lostReason.trim().toLowerCase();
    const entry = reasons.get(key) ?? { label: lostReason.trim(), count: 0 };
    entry.count += 1;
    reasons.set(key, entry);
  }
  const staff = new Map<string, { name: string; done: number; late: number }>();
  for (const row of followUps) {
    const name = row.doneBy?.name ?? "Unknown";
    const entry = staff.get(name) ?? { name, done: 0, late: 0 };
    entry.done += 1;
    if (row.doneAt && toDay(row.doneAt) > dbToDay(row.dueDate)) entry.late += 1;
    staff.set(name, entry);
  }
  const count = (kind: string) => messages.find((row) => row.kind === kind)?._count ?? 0;
  const came = visits.filter((row) => row.status !== "NO_SHOW" && row.status !== "BOOKED").reduce((sum, row) => sum + row._count, 0);
  const missed = visits.find((row) => row.status === "NO_SHOW")?._count ?? 0;

  return {
    trend: months.map((key) => {
      const rows = recent.filter((row) => monthOf(toDay(row.createdAt)) === key);
      return { month: key, total: rows.length, converted: rows.filter((row) => row.status === "CONVERTED").length };
    }),
    total: enquiries.length,
    converted: enquiries.filter((row) => row.status === "CONVERTED").length,
    lost: enquiries.filter((row) => row.status === "LOST").length,
    bySource: group(enquiries, (row) => SOURCE_LABELS[row.source]),
    byInterest: group(enquiries, (row) => INTEREST_LABELS[row.interest]),
    byStaff: group(enquiries, (row) => row.assignedTo?.name ?? "Nobody"),
    byReferrer: group(enquiries.filter((row) => row.referrer), (row) => row.referrer!.name),
    reasons: [...reasons.values()].sort((a, b) => b.count - a.count),
    followUps: [...staff.values()].sort((a, b) => b.done - a.done),
    contacts: { calls: count("CALL"), whatsapp: count("WHATSAPP"), sms: count("SMS") },
    visits: { came, missed },
    rating,
    complaints: { opened, solved },
  };
}
