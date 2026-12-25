import "server-only";
import { Prisma } from "@/generated/prisma/client";
import type { AutoMessageKind } from "@/generated/prisma/enums";
import { SESSION_LABELS } from "@/features/appointments/status";
import { getSettings } from "@/features/billing/queries";
import { addDays, dayToDb, dbToDay, formatDay, hourNow, startOfDay, today } from "@/lib/dates";
import { db } from "@/lib/db";
import { siteUrl } from "@/lib/site";
import { ensureFeedback } from "./outreach";
import { hospitalValues } from "./queries";
import { fillTemplate } from "./rules";
import { crmSystemUserId } from "./system-user";
import { AUTO_TEMPLATES, sendWati, templateValues, watiReady } from "./wati";

/** Messages go only at a decent hour, and reminders only after staff have had time to send their own. */
const FIRST_HOUR = 9;
const REMINDER_HOUR = 10;
const LAST_HOUR = 19;
const PER_RUN = 25;
const AT_ONCE = 5;
const TIME_LIMIT_MS = 10_000;

type Job = { kind: AutoMessageKind; template: string; appointmentId: string; patientId: string; phone: string; values: Record<string, string> };

/**
 * Sends the messages that are due: reminders for tomorrow's appointments and
 * feedback links for yesterday's visits. Runs every 15 minutes. Each message
 * is written down before it is sent, so it can never go twice; one that fails
 * is shown to staff instead of being tried again.
 */
export async function runAutoMessages() {
  const totals = { accepted: 0, failed: 0, unclear: 0 };
  const settings = await getSettings();
  const hour = hourNow();
  if (!watiReady() || hour < FIRST_HOUR || hour >= LAST_HOUR) return totals;
  const started = Date.now();
  const hospital = await hospitalValues();
  const jobs: Job[] = [];
  const person = { select: { id: true, name: true, phone: true } } as const;

  if (settings.autoReminders && settings.autoReminderTemplate && hour >= REMINDER_HOUR) {
    const visits = await db.appointment.findMany({
      where: {
        date: dayToDb(addDays(today(), 1)), status: "BOOKED", patient: { noMessages: false },
        autoMessages: { none: { kind: "REMINDER" } }, crmActivities: { none: { kind: { in: ["WHATSAPP", "SMS"] } } },
      },
      select: { id: true, date: true, session: true, token: true, patient: person, doctor: { select: { name: true } } },
      orderBy: { createdAt: "asc" }, take: PER_RUN,
    });
    jobs.push(...visits.map((visit) => ({
      kind: "REMINDER" as const, template: settings.autoReminderTemplate!, appointmentId: visit.id, patientId: visit.patient.id, phone: visit.patient.phone,
      values: templateValues("REMINDER", {
        ...hospital, name: visit.patient.name, doctor: visit.doctor.name, token: String(visit.token),
        date: formatDay(dbToDay(visit.date), { weekday: "long", day: "numeric", month: "long" }), session: SESSION_LABELS[visit.session].toLowerCase(),
      }),
    })));
  }

  if (settings.autoFeedback && settings.autoFeedbackTemplate && jobs.length < PER_RUN) {
    const where = {
      date: dayToDb(addDays(today(), -1)), status: "DONE",
      // One request a day, even after seeing two doctors.
      patient: { noMessages: false, feedbacks: { none: { askedAt: { gte: startOfDay(addDays(today(), -1)) } } } },
      autoMessages: { none: { kind: "FEEDBACK" } },
      OR: [{ feedback: null }, { feedback: { askedAt: null, submittedAt: null } }],
    } satisfies Prisma.AppointmentWhereInput;
    const visits = await db.appointment.findMany({ where, select: { id: true, patientId: true }, distinct: ["patientId"], orderBy: { createdAt: "asc" }, take: PER_RUN - jobs.length });
    await ensureFeedback(visits);
    const [ready, site] = await Promise.all([
      db.appointment.findMany({
        where: { id: { in: visits.map((visit) => visit.id) } },
        select: { id: true, patient: person, doctor: { select: { name: true } }, feedback: { select: { code: true } } },
      }),
      siteUrl(),
    ]);
    jobs.push(...ready.map((visit) => ({
      kind: "FEEDBACK" as const, template: settings.autoFeedbackTemplate!, appointmentId: visit.id, patientId: visit.patient.id, phone: visit.patient.phone,
      values: templateValues("FEEDBACK", { ...hospital, name: visit.patient.name, doctor: visit.doctor.name, link: `${site}/feedback/${visit.feedback!.code}` }),
    })));
  }

  if (jobs.length === 0) return totals;
  const userId = await crmSystemUserId(db);
  while (jobs.length > 0 && Date.now() - started < TIME_LIMIT_MS) {
    const results = await Promise.all(jobs.splice(0, AT_ONCE).map((job) => send(job, userId)));
    for (const status of results) {
      if (status === "ACCEPTED") totals.accepted += 1;
      if (status === "FAILED") totals.failed += 1;
      if (status === "SENDING") totals.unclear += 1;
    }
  }
  return totals;
}

async function send(job: Job, userId: string) {
  const { kind, appointmentId, patientId, phone } = job;
  // Whoever writes the row first sends it; a second run finds it taken.
  const row = await db.autoMessage.create({ data: { kind, appointmentId, phone } }).catch((error) => {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") return null;
    throw error;
  });
  if (!row) return null;
  const result = await sendWati({ template: job.template, phone, values: job.values, reference: row.id });
  await db.$transaction(async (tx) => {
    await tx.autoMessage.update({ where: { id: row.id }, data: { status: result.status, error: result.status === "ACCEPTED" ? null : result.error } });
    if (result.status !== "ACCEPTED") return;
    await tx.crmActivity.create({
      data: { kind: "WHATSAPP", text: fillTemplate(AUTO_TEMPLATES[kind].body, job.values), appointmentId: kind === "REMINDER" ? appointmentId : null, patientId, userId },
    });
    if (kind === "FEEDBACK") await tx.feedback.update({ where: { appointmentId }, data: { askedAt: new Date() } });
  });
  return result.status;
}

export const recentAutoMessages = () =>
  db.autoMessage.findMany({
    include: { appointment: { select: { id: true, patient: { select: { name: true } } } } },
    orderBy: { createdAt: "desc" }, take: 20,
  });
