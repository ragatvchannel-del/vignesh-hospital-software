import "server-only";
import { randomBytes } from "node:crypto";
import type { Prisma } from "@/generated/prisma/client";
import type { Gender } from "@/generated/prisma/enums";
import { addDays, dayToDb, startOfDay, today } from "@/lib/dates";
import { db } from "@/lib/db";
import { FEEDBACK_DAYS } from "./rules";

/** Visits that count as "came, or is coming". */
const ACTIVE = ["BOOKED", "WAITING", "IN_CONSULTATION", "DONE"] as const;
const MISSED_DAYS = 30;
export const RECALL_MONTHS = [3, 6, 12] as const;
export const RECALL_SHOWN = 100;
/** Someone contacted this recently is left off the invite-back list. */
const RECENT_CONTACT_DAYS = 30;

const lastMessage = {
  where: { kind: { in: ["WHATSAPP", "SMS"] } },
  orderBy: { createdAt: "desc" },
  take: 1,
  include: { user: { select: { name: true } } },
} satisfies Prisma.CrmActivityFindManyArgs;

/**
 * Patients who did not come in the last 30 days and have not come or booked
 * since. Past appointments nobody marked as arrived are included too.
 */
export async function missedVisits() {
  const now = today();
  const since = dayToDb(addDays(now, -MISSED_DAYS));
  const rows = await db.appointment.findMany({
    where: {
      OR: [
        { status: "NO_SHOW", date: { gte: since, lte: dayToDb(now) } },
        { status: "BOOKED", date: { gte: since, lt: dayToDb(now) } },
      ],
    },
    select: {
      id: true, date: true, status: true, createdAt: true,
      doctor: { select: { id: true, name: true } },
      patient: {
        select: {
          id: true, name: true, number: true, phone: true, noMessages: true,
          appointments: { where: { date: { gte: since }, status: { in: [...ACTIVE] } }, select: { id: true, date: true, status: true, createdAt: true } },
          followUps: { where: { status: "OPEN", purpose: "MISSED_VISIT" }, take: 1, select: { dueDate: true } },
        },
      },
      crmActivities: lastMessage,
    },
    orderBy: [{ date: "desc" }, { token: "asc" }],
    take: 500,
  });
  const seen = new Set<string>();
  return rows.filter((row) => {
    if (seen.has(row.patient.id)) return false;
    seen.add(row.patient.id);
    const day = dayToDb(now);
    return !row.patient.appointments.some((other) => {
      if (other.id === row.id) return false;
      // An old booking nobody marked is another miss, not a visit.
      if (other.status === "BOOKED" && other.date < day) return false;
      return other.date >= row.date;
    });
  });
}

/** The same day, some months before today. */
export function monthsAgo(months: number) {
  const [year, month, date] = today().split("-").map(Number);
  const first = new Date(Date.UTC(year, month - 1 - months, 1));
  const last = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0)).getUTCDate();
  first.setUTCDate(Math.min(date, last));
  return first.toISOString().slice(0, 10);
}

/** Has been seen, but not since the given day, with nothing booked. */
const notSince = (day: string): Prisma.PatientWhereInput => ({
  appointments: { some: { status: "DONE" }, none: { date: { gt: dayToDb(day) }, status: { in: [...ACTIVE] } } },
});

function lapsedWhere(months: number, includeContacted: boolean): Prisma.PatientWhereInput {
  return {
    noMessages: false,
    ...notSince(monthsAgo(months)),
    ...(!includeContacted && {
      crmActivities: { none: { kind: { in: ["WHATSAPP", "SMS", "CALL"] }, createdAt: { gte: startOfDay(addDays(today(), -RECENT_CONTACT_DAYS)) } } },
      followUps: { none: { status: "OPEN" } },
    }),
  };
}

/** Patients not seen for some months, the most recent visitors first. */
export async function lapsedPatients(months: number, includeContacted: boolean) {
  const where = lapsedWhere(months, includeContacted);
  const [latest, total] = await Promise.all([
    db.appointment.groupBy({
      by: ["patientId"], where: { status: "DONE", patient: where }, _max: { date: true },
      orderBy: { _max: { date: "desc" } }, take: RECALL_SHOWN,
    }),
    db.patient.count({ where }),
  ]);
  const patients = await db.patient.findMany({
    where: { id: { in: latest.map((row) => row.patientId) } },
    select: {
      id: true, name: true, number: true, phone: true,
      appointments: { where: { status: "DONE" }, orderBy: { date: "desc" }, take: 1, select: { date: true, doctor: { select: { name: true } } } },
      crmActivities: lastMessage,
    },
  });
  const byId = new Map(patients.map((patient) => [patient.id, patient]));
  return { total, patients: latest.flatMap((row) => byId.get(row.patientId) ?? []) };
}

/* Feedback */

/** Gives each of these visits its private feedback link, once. */
export async function ensureFeedback(visits: { id: string; patientId: string }[]) {
  if (visits.length === 0) return;
  await db.feedback.createMany({
    data: visits.map((visit) => ({ appointmentId: visit.id, patientId: visit.patientId, code: randomBytes(16).toString("base64url") })),
    skipDuplicates: true,
  });
}

/** Finished visits of the last week whose patients have not answered, each with its link. */
export async function feedbackToAsk() {
  const where = {
    status: "DONE",
    date: { gte: dayToDb(addDays(today(), -7)), lte: dayToDb(today()) },
    patient: { noMessages: false },
    OR: [{ feedback: null }, { feedback: { submittedAt: null } }],
  } satisfies Prisma.AppointmentWhereInput;
  await ensureFeedback(await db.appointment.findMany({ where: { ...where, OR: undefined, feedback: null }, select: { id: true, patientId: true }, take: 500 }));
  return db.appointment.findMany({
    where,
    select: {
      id: true, date: true,
      doctor: { select: { name: true } },
      patient: { select: { id: true, name: true, number: true, phone: true } },
      feedback: { select: { id: true, code: true, askedAt: true } },
    },
    orderBy: [{ date: "desc" }, { token: "asc" }],
    take: 200,
  });
}

export const feedbackReceived = (lowOnly: boolean) =>
  db.feedback.findMany({
    where: { submittedAt: { not: null }, ...(lowOnly && { rating: { lte: 2 } }) },
    include: {
      patient: { select: { id: true, name: true, number: true } },
      appointment: { select: { date: true, doctor: { select: { name: true } } } },
      complaint: { select: { id: true, number: true, status: true } },
    },
    orderBy: { submittedAt: "desc" },
    take: 100,
  });

/** Average and spread of the ratings received since a day. */
export async function ratingSummary(from: string, until?: string) {
  const rows = await db.feedback.groupBy({
    by: ["rating"], _count: true,
    where: { rating: { not: null }, submittedAt: { gte: startOfDay(from), ...(until && { lt: startOfDay(until) }) } },
  });
  const counts = [5, 4, 3, 2, 1].map((rating) => ({ rating, count: rows.find((row) => row.rating === rating)?._count ?? 0 }));
  const total = counts.reduce((sum, row) => sum + row.count, 0);
  return { total, counts, average: total ? counts.reduce((sum, row) => sum + row.rating * row.count, 0) / total : null };
}

/** The visit a feedback link is about, or null when the link is wrong or too old. */
export const feedbackByCode = (code: string) =>
  db.feedback.findFirst({
    where: { code, createdAt: { gte: startOfDay(addDays(today(), -FEEDBACK_DAYS)) } },
    select: { code: true, submittedAt: true, rating: true, appointment: { select: { date: true, doctor: { select: { name: true } } } } },
  });

/* Campaigns */

export const CAMPAIGN_LIMIT = 500;
export const VISITED = { any: "Any time", recent: "In the last 6 months", older: "Not in the last 6 months" } as const;
export type Audience = { gender: Gender | null; minAge: number | null; maxAge: number | null; visited: keyof typeof VISITED; doctorId: string | null };

const bornBefore = (age: number) => {
  const now = today();
  return `${Number(now.slice(0, 4)) - age}${now.slice(4).replace("-02-29", "-02-28")}`;
};

/** Only patients who agreed to such messages and have not asked for them to stop. */
export function audienceWhere({ gender, minAge, maxAge, visited, doctorId }: Audience): Prisma.PatientWhereInput {
  const day = monthsAgo(6);
  return {
    noMessages: false,
    offersAgreedAt: { not: null },
    ...(gender && { gender }),
    ...((minAge !== null || maxAge !== null) && {
      dateOfBirth: {
        ...(minAge !== null && { lte: dayToDb(bornBefore(minAge)) }),
        ...(maxAge !== null && { gt: dayToDb(bornBefore(maxAge + 1)) }),
      },
    }),
    AND: [
      ...(doctorId ? [{ appointments: { some: { doctorId, status: "DONE" as const } } }] : []),
      ...(visited === "recent" ? [{ appointments: { some: { status: "DONE" as const, date: { gt: dayToDb(day) } } } }] : []),
      ...(visited === "older" ? [notSince(day)] : []),
    ],
  };
}

/** Counts for the CRM overview's work list. */
export async function outreachCounts() {
  const [missed, lapsed, complaints, website, rating] = await Promise.all([
    missedVisits(),
    db.patient.count({ where: lapsedWhere(6, false) }),
    db.complaint.count({ where: { status: { not: "RESOLVED" } } }),
    db.enquiry.count({ where: { source: "WEBSITE", status: "NEW" } }),
    ratingSummary(addDays(today(), -30)),
  ]);
  return { missed: missed.filter((row) => !row.crmActivities[0] && !row.patient.followUps[0]).length, lapsed, complaints, website, rating };
}

/** Reads the group chosen on the new campaign page, from the address or the form. */
export function parseAudience(raw: Record<string, unknown>): Audience {
  const age = (value: unknown) => (typeof value === "string" && /^\d{1,3}$/.test(value) ? Number(value) : null);
  return {
    gender: (["MALE", "FEMALE", "OTHER"] as const).find((option) => option === raw.gender) ?? null,
    minAge: age(raw.minAge),
    maxAge: age(raw.maxAge),
    visited: (Object.keys(VISITED) as Audience["visited"][]).find((option) => option === raw.visited) ?? "any",
    doctorId: typeof raw.doctorId === "string" && raw.doctorId ? raw.doctorId.slice(0, 50) : null,
  };
}

/** "Women, aged 40 and above, seen by Dr. Priya" */
export async function describeAudience({ gender, minAge, maxAge, visited, doctorId }: Audience) {
  const doctor = doctorId ? await db.user.findUnique({ where: { id: doctorId }, select: { name: true } }) : null;
  return [
    gender === "MALE" ? "Men" : gender === "FEMALE" ? "Women" : gender === "OTHER" ? "Other gender" : "Everyone",
    minAge !== null && maxAge !== null ? `aged ${minAge} to ${maxAge}` : minAge !== null ? `aged ${minAge} and above` : maxAge !== null ? `aged up to ${maxAge}` : null,
    visited === "recent" ? "seen in the last 6 months" : visited === "older" ? "not seen in the last 6 months" : null,
    doctor && `seen by ${doctor.name}`,
  ].filter(Boolean).join(", ");
}
