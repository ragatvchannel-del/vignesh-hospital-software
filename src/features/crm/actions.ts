"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { patientNumber } from "@/features/patients/format";
import { writeAudit } from "@/lib/audit";
import { dayToDb, formatDay, isDay, today } from "@/lib/dates";
import { db } from "@/lib/db";
import { requireModule } from "@/lib/session";
import { convertEnquiry } from "./convert";
import {
  enquiryNumber, INTERESTS, PURPOSE_LABELS, PURPOSES, SOURCES, STATUS_LABELS, STATUSES, TEMPLATE_KEYS, tenDigits,
} from "./rules";

export type CrmState = {
  error?: string;
  success?: string;
  values?: Record<string, string>;
  /** Existing people with the same phone, shown before saving a new enquiry. */
  matches?: { href: string; label: string }[];
} | undefined;

const id = z.string().min(1).max(50);
const optionalId = z.string().max(50).transform((v) => v || null);
const maybeId = z.string().max(50).optional().transform((v) => v || null);
const day = z.string().refine(isDay, "Choose a valid date.");
const text = (max: number) => z.string().trim().max(max, `Keep this under ${max} characters.`);

const refresh = () => {
  revalidatePath("/crm", "layout");
  revalidatePath("/patients", "layout");
  revalidatePath("/appointments", "layout");
};

/* Enquiries */

const enquirySchema = z.object({
  name: text(100).min(2, "Enter the person's name."),
  phone: z.string().transform((value, ctx) => {
    const phone = tenDigits(value);
    if (!phone) ctx.addIssue({ code: "custom", message: "Enter a 10-digit phone number." });
    return phone ?? "";
  }),
  source: z.enum(SOURCES, "Choose where the enquiry came from."),
  interest: z.enum(INTERESTS, "Choose what they asked about."),
  details: text(1000),
  doctorId: optionalId,
  assignedToId: optionalId,
  referrerId: maybeId,
  followUpOn: z.string().refine((v) => v === "" || isDay(v), "Choose a valid follow-up date."),
});

export async function saveEnquiry(_: CrmState, form: FormData): Promise<CrmState> {
  const user = await requireModule("crm");
  const raw = Object.fromEntries(form) as Record<string, string>;
  const parsed = enquirySchema.safeParse({ followUpOn: "", ...raw });
  if (!parsed.success) return { error: parsed.error.issues[0].message, values: raw };
  const { followUpOn, details, ...data } = parsed.data;
  const enquiryId = raw.id || null;
  const before = enquiryId ? await db.enquiry.findUnique({ where: { id: enquiryId } }) : null;
  if (enquiryId && !before) return { error: "This enquiry could not be found." };
  if (followUpOn && followUpOn < today()) return { error: "The follow-up date has passed.", values: raw };
  if (data.doctorId && !(await db.user.findFirst({ where: { id: data.doctorId, role: "DOCTOR" } }))) return { error: "Choose a doctor from the list.", values: raw };
  if (data.referrerId && !(await db.referrer.findUnique({ where: { id: data.referrerId } }))) return { error: "Choose who referred them from the list.", values: raw };

  // Warn once about people already known by this phone.
  if (!before && raw.confirmNew !== "yes") {
    const [patients, enquiries] = await Promise.all([
      db.patient.findMany({ where: { phone: data.phone }, select: { id: true, name: true, number: true }, take: 5 }),
      db.enquiry.findMany({ where: { phone: data.phone }, select: { id: true, name: true, number: true, status: true }, orderBy: { createdAt: "desc" }, take: 5 }),
    ]);
    if (patients.length || enquiries.length) {
      return {
        values: raw,
        matches: [
          ...patients.map((p) => ({ href: `/patients/${p.id}`, label: `${p.name}, patient ${patientNumber(p.number)}` })),
          ...enquiries.map((e) => ({ href: `/crm/enquiries/${e.id}`, label: `${e.name}, enquiry ${enquiryNumber(e.number)} (${STATUS_LABELS[e.status].toLowerCase()})` })),
        ],
      };
    }
  }

  const savedId = await db.$transaction(async (tx) => {
    const saved = before
      ? await tx.enquiry.update({ where: { id: before.id }, data: { ...data, details: details || null } })
      : await tx.enquiry.create({ data: { ...data, details: details || null, madeById: user.id, assignedToId: data.assignedToId ?? user.id } });
    if (!before && followUpOn) {
      await tx.followUp.create({
        data: { enquiryId: saved.id, dueDate: dayToDb(followUpOn), purpose: "ENQUIRY", assignedToId: saved.assignedToId, madeById: user.id },
      });
    }
    await writeAudit(tx, {
      userId: user.id, action: before ? "enquiry.update" : "enquiry.add", entity: "Enquiry", entityId: saved.id,
      details: before ? { before, after: saved } : { name: saved.name, source: saved.source, interest: saved.interest },
    });
    return saved.id;
  });
  refresh();
  if (!before) redirect(`/crm/enquiries/${savedId}`);
  return { success: "Saved." };
}

const statusSchema = z.object({ id, status: z.enum(STATUSES), lostReason: text(200) });

export async function setEnquiryStatus(_: CrmState, form: FormData): Promise<CrmState> {
  const user = await requireModule("crm");
  const parsed = statusSchema.safeParse({ lostReason: "", ...Object.fromEntries(form) });
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const { status, lostReason } = parsed.data;
  if (status === "LOST" && lostReason.length < 3) return { error: "Say why they are not interested." };
  if (status === "CONVERTED") return { error: "Use “Make patient” so the enquiry is linked to the patient record." };
  const result = await db.$transaction(async (tx) => {
    const enquiry = await tx.enquiry.findUnique({ where: { id: parsed.data.id } });
    if (!enquiry) return { error: "This enquiry could not be found." };
    if (enquiry.status === status) return { error: `It is already marked ${STATUS_LABELS[status].toLowerCase()}.` };
    await tx.enquiry.update({ where: { id: enquiry.id }, data: { status, lostReason: status === "LOST" ? lostReason : null } });
    if (status === "LOST") {
      await tx.followUp.updateMany({ where: { enquiryId: enquiry.id, status: "OPEN" }, data: { status: "CANCELLED", outcome: "Not interested", doneAt: new Date(), doneById: user.id } });
    }
    const line = `${STATUS_LABELS[enquiry.status]} → ${STATUS_LABELS[status]}${status === "LOST" ? `: ${lostReason}` : ""}`;
    await tx.crmActivity.create({ data: { kind: "STATUS", text: line, enquiryId: enquiry.id, userId: user.id } });
    await writeAudit(tx, { userId: user.id, action: "enquiry.status", entity: "Enquiry", entityId: enquiry.id, details: { from: enquiry.status, to: status, lostReason } });
    return { success: `Marked ${STATUS_LABELS[status].toLowerCase()}.` };
  });
  refresh();
  return result;
}

/** Links an enquiry to a registered patient and marks it converted. */
export async function linkPatient(_: CrmState, form: FormData): Promise<CrmState> {
  const user = await requireModule("crm");
  const parsed = z.object({ id, patientId: id }).safeParse(Object.fromEntries(form));
  if (!parsed.success) return { error: "Choose the patient." };
  await db.$transaction(async (tx) => {
    const patient = await tx.patient.findUniqueOrThrow({ where: { id: parsed.data.patientId }, select: { id: true, name: true, number: true } });
    await convertEnquiry(tx, parsed.data.id, patient, user.id);
  });
  refresh();
  return { success: "Linked to the patient record." };
}

/* Contact history */

const activitySchema = z.object({
  kind: z.enum(["NOTE", "CALL"]),
  text: text(1000).min(2, "Write what happened."),
  enquiryId: optionalId,
  patientId: optionalId,
  complaintId: maybeId,
});

export async function addActivity(_: CrmState, form: FormData): Promise<CrmState> {
  const user = await requireModule("crm");
  const raw = Object.fromEntries(form) as Record<string, string>;
  const parsed = activitySchema.safeParse({ enquiryId: "", patientId: "", ...raw });
  if (!parsed.success) return { error: parsed.error.issues[0].message, values: raw };
  const { kind, text: body, enquiryId, patientId, complaintId } = parsed.data;
  if (!enquiryId && !patientId && !complaintId) return { error: "Nothing to add this to." };
  await db.$transaction(async (tx) => {
    await tx.crmActivity.create({ data: { kind, text: body, enquiryId, patientId, complaintId, userId: user.id } });
    // Talking to a new enquiry moves it along the pipeline.
    if (kind === "CALL" && enquiryId) await tx.enquiry.updateMany({ where: { id: enquiryId, status: "NEW" }, data: { status: "CONTACTED" } });
  });
  refresh();
  return { success: kind === "CALL" ? "Call added." : "Note added." };
}

const messageSchema = z.object({
  kind: z.enum(["WHATSAPP", "SMS"]),
  text: text(1000).min(1),
  enquiryId: maybeId,
  patientId: maybeId,
  appointmentId: maybeId,
  billId: maybeId,
  complaintId: maybeId,
  feedbackId: maybeId,
  campaignId: maybeId,
});

/** Called when a WhatsApp or SMS button is pressed, so the history shows who sent what. */
export async function logMessage(input: z.input<typeof messageSchema>) {
  const user = await requireModule("crm");
  const parsed = messageSchema.safeParse(input);
  if (!parsed.success) return;
  const { feedbackId, campaignId, ...data } = parsed.data;
  if (!data.enquiryId && !data.patientId && !data.appointmentId && !data.billId && !data.complaintId) return;
  await db.$transaction(async (tx) => {
    await tx.crmActivity.create({ data: { ...data, userId: user.id } });
    if (feedbackId) await tx.feedback.updateMany({ where: { id: feedbackId }, data: { askedAt: new Date() } });
    if (campaignId && data.patientId) {
      await tx.campaignRecipient.updateMany({ where: { campaignId, patientId: data.patientId, sentAt: null }, data: { sentAt: new Date(), sentById: user.id } });
    }
    if (data.enquiryId) await tx.enquiry.updateMany({ where: { id: data.enquiryId, status: "NEW" }, data: { status: "CONTACTED" } });
  });
  refresh();
}

/* Follow-ups */

const followUpSchema = z.object({
  enquiryId: optionalId,
  patientId: optionalId,
  appointmentId: optionalId,
  dueDate: day,
  purpose: z.enum(PURPOSES, "Choose what the follow-up is for."),
  note: text(300),
  assignedToId: optionalId,
});

export async function addFollowUp(_: CrmState, form: FormData): Promise<CrmState> {
  const user = await requireModule("crm");
  const raw = Object.fromEntries(form) as Record<string, string>;
  const parsed = followUpSchema.safeParse({ enquiryId: "", patientId: "", appointmentId: "", assignedToId: "", note: "", ...raw });
  if (!parsed.success) return { error: parsed.error.issues[0].message, values: raw };
  const { dueDate, note, ...data } = parsed.data;
  if (!data.enquiryId && !data.patientId) return { error: "Nothing to follow up." };
  if (dueDate < today()) return { error: "Choose today or a later date.", values: raw };
  await db.$transaction(async (tx) => {
    const saved = await tx.followUp.create({
      data: { ...data, dueDate: dayToDb(dueDate), note: note || null, assignedToId: data.assignedToId ?? user.id, madeById: user.id },
    });
    await writeAudit(tx, { userId: user.id, action: "followup.add", entity: "FollowUp", entityId: saved.id, details: { dueDate, purpose: data.purpose } });
  });
  refresh();
  return { success: `${PURPOSE_LABELS[data.purpose]} planned for ${formatDay(dueDate)}.` };
}

const closeSchema = z.object({
  id,
  outcome: text(300).min(2, "Write the outcome, such as “Will come on Monday”."),
  next: z.string().refine((v) => v === "" || isDay(v), "Choose a valid date for the next follow-up."),
  cancel: z.enum(["yes", ""]).default(""),
});

/** Marks a follow-up done (or not needed), optionally planning the next one. */
export async function closeFollowUp(_: CrmState, form: FormData): Promise<CrmState> {
  const user = await requireModule("crm");
  const raw = Object.fromEntries(form) as Record<string, string>;
  const parsed = closeSchema.safeParse({ next: "", ...raw });
  if (!parsed.success) return { error: parsed.error.issues[0].message, values: raw };
  const { outcome, next, cancel } = parsed.data;
  if (next && next < today()) return { error: "The next follow-up date has passed.", values: raw };
  const result = await db.$transaction(async (tx) => {
    const followUp = await tx.followUp.findUnique({ where: { id: parsed.data.id } });
    if (!followUp || followUp.status !== "OPEN") return { error: "This follow-up is already closed." };
    await tx.followUp.update({
      where: { id: followUp.id },
      data: { status: cancel ? "CANCELLED" : "DONE", outcome, doneAt: new Date(), doneById: user.id },
    });
    await tx.crmActivity.create({
      data: {
        kind: "NOTE", text: `${PURPOSE_LABELS[followUp.purpose]} ${cancel ? "not needed" : "done"}: ${outcome}`,
        enquiryId: followUp.enquiryId, patientId: followUp.patientId, userId: user.id,
      },
    });
    if (next) {
      await tx.followUp.create({
        data: {
          enquiryId: followUp.enquiryId, patientId: followUp.patientId, appointmentId: followUp.appointmentId, purpose: followUp.purpose,
          dueDate: dayToDb(next), note: followUp.note, assignedToId: followUp.assignedToId, madeById: user.id,
        },
      });
    }
    if (followUp.enquiryId) await tx.enquiry.updateMany({ where: { id: followUp.enquiryId, status: "NEW" }, data: { status: "CONTACTED" } });
    await writeAudit(tx, { userId: user.id, action: cancel ? "followup.cancel" : "followup.done", entity: "FollowUp", entityId: followUp.id, details: { outcome, next } });
    return { success: next ? `Done. Next follow-up on ${formatDay(next)}.` : "Done." };
  });
  refresh();
  return result;
}

/* Message templates */

export async function saveTemplate(_: CrmState, form: FormData): Promise<CrmState> {
  const user = await requireModule("crm", ["ADMIN"]);
  const parsed = z.object({ key: z.enum(TEMPLATE_KEYS), body: text(600).min(10, "The message is too short.") }).safeParse(Object.fromEntries(form));
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const { key, body } = parsed.data;
  await db.$transaction(async (tx) => {
    await tx.messageTemplate.upsert({ where: { key }, create: { key, body }, update: { body } });
    await writeAudit(tx, { userId: user.id, action: "template.update", entity: "MessageTemplate", entityId: key, details: { body } });
  });
  refresh();
  return { success: "Saved." };
}

