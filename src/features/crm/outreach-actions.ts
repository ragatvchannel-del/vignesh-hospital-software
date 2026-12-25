"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { writeAudit } from "@/lib/audit";
import { dayToDb, today } from "@/lib/dates";
import { db } from "@/lib/db";
import { requireModule } from "@/lib/session";
import type { CrmState } from "./actions";
import { audienceWhere, CAMPAIGN_LIMIT, describeAudience, parseAudience } from "./outreach";
import { AREAS, COMPLAINT_LABELS, PURPOSE_LABELS, REFERRER_KINDS, tenDigits } from "./rules";
import { sampleTemplate, sendWati, watiReady } from "./wati";

const id = z.string().min(1).max(50);
const maybeId = z.string().max(50).optional().transform((v) => v || null);
const text = (max: number) => z.string().trim().max(max, `Keep this under ${max} characters.`);
const phone = z.string().transform((value, ctx) => {
  const digits = tenDigits(value);
  if (!digits) ctx.addIssue({ code: "custom", message: "Enter a 10-digit phone number." });
  return digits ?? "";
});
const optionalPhone = z.string().transform((value, ctx) => {
  if (!value.trim()) return null;
  const digits = tenDigits(value);
  if (!digits) ctx.addIssue({ code: "custom", message: "Enter a 10-digit phone number, or leave it empty." });
  return digits;
});

const refresh = () => {
  revalidatePath("/crm", "layout");
  revalidatePath("/patients", "layout");
};

/* Calling patients back */

/** Puts a patient on today's follow-up list, once. */
export async function planCallBack(_: CrmState, form: FormData): Promise<CrmState> {
  const user = await requireModule("crm");
  const parsed = z.object({ patientId: id, purpose: z.enum(["MISSED_VISIT", "RECALL"]) }).safeParse(Object.fromEntries(form));
  if (!parsed.success) return { error: "Choose the patient again." };
  const { patientId, purpose } = parsed.data;
  const result = await db.$transaction(async (tx) => {
    if (await tx.followUp.findFirst({ where: { patientId, purpose, status: "OPEN" } })) return { error: "This patient is already on the follow-up list." };
    const saved = await tx.followUp.create({ data: { patientId, purpose, dueDate: dayToDb(today()), assignedToId: user.id, madeById: user.id } });
    await writeAudit(tx, { userId: user.id, action: "followup.add", entity: "FollowUp", entityId: saved.id, details: { dueDate: today(), purpose } });
    return { success: `${PURPOSE_LABELS[purpose]} added to your follow-ups.` };
  });
  refresh();
  return result;
}

/**
 * The patient asked for messages to stop. "offers" stops only campaigns;
 * "all" also stops reminders and invitations.
 */
export async function stopMessages(_: CrmState, form: FormData): Promise<CrmState> {
  const user = await requireModule("crm");
  const parsed = z.object({ patientId: id, what: z.enum(["offers", "all"]) }).safeParse(Object.fromEntries(form));
  if (!parsed.success) return { error: "Choose the patient again." };
  const { patientId, what } = parsed.data;
  await db.$transaction(async (tx) => {
    await tx.patient.update({ where: { id: patientId }, data: { offersAgreedAt: null, ...(what === "all" && { noMessages: true }) } });
    await tx.crmActivity.create({
      data: { kind: "NOTE", patientId, userId: user.id, text: what === "all" ? "Asked not to be messaged." : "Asked to stop health camp and offer messages." },
    });
    await writeAudit(tx, { userId: user.id, action: "patient.stop-messages", entity: "Patient", entityId: patientId, details: { what } });
  });
  refresh();
  return { success: "Noted. They will not be messaged." };
}

/* Complaints */

const complaintSchema = z.object({
  name: text(100).min(2, "Enter the person's name."),
  phone,
  area: z.enum(AREAS, "Choose what it is about."),
  details: text(2000).min(5, "Write what happened."),
  patientId: maybeId,
  assignedToId: maybeId,
});

export async function addComplaint(_: CrmState, form: FormData): Promise<CrmState> {
  const user = await requireModule("crm");
  const raw = Object.fromEntries(form) as Record<string, string>;
  const parsed = complaintSchema.safeParse(raw);
  if (!parsed.success) return { error: parsed.error.issues[0].message, values: raw };
  const { patientId, assignedToId, ...data } = parsed.data;
  if (patientId && !(await db.patient.findUnique({ where: { id: patientId } }))) return { error: "This patient could not be found.", values: raw };
  const saved = await db.$transaction(async (tx) => {
    const complaint = await tx.complaint.create({ data: { ...data, patientId, assignedToId: assignedToId ?? user.id, madeById: user.id } });
    await writeAudit(tx, { userId: user.id, action: "complaint.add", entity: "Complaint", entityId: complaint.id, details: { area: data.area } });
    return complaint;
  });
  refresh();
  redirect(`/crm/complaints/${saved.id}`);
}

const complaintStatusSchema = z.object({
  id,
  assignedToId: maybeId,
  status: z.enum(["OPEN", "IN_PROGRESS", "RESOLVED"]),
  resolution: text(1000),
});

export async function updateComplaint(_: CrmState, form: FormData): Promise<CrmState> {
  const user = await requireModule("crm");
  const raw = Object.fromEntries(form) as Record<string, string>;
  const parsed = complaintStatusSchema.safeParse({ resolution: "", ...raw });
  if (!parsed.success) return { error: parsed.error.issues[0].message, values: raw };
  const { status, resolution, assignedToId } = parsed.data;
  if (status === "RESOLVED" && resolution.length < 3) return { error: "Write how it was solved.", values: raw };
  const result = await db.$transaction(async (tx) => {
    const before = await tx.complaint.findUnique({ where: { id: parsed.data.id } });
    if (!before) return { error: "This complaint could not be found." };
    const solved = status === "RESOLVED";
    await tx.complaint.update({
      where: { id: before.id },
      data: {
        status, assignedToId,
        ...(solved
          ? { resolution, ...(before.status !== "RESOLVED" && { resolvedAt: new Date(), resolvedById: user.id }) }
          : { resolution: null, resolvedAt: null, resolvedById: null }),
      },
    });
    if (before.status !== status) {
      await tx.crmActivity.create({
        data: { kind: "STATUS", complaintId: before.id, userId: user.id, text: `${COMPLAINT_LABELS[before.status]} → ${COMPLAINT_LABELS[status]}${solved ? `: ${resolution}` : ""}` },
      });
    }
    await writeAudit(tx, { userId: user.id, action: "complaint.update", entity: "Complaint", entityId: before.id, details: { from: before.status, to: status, assignedToId, resolution } });
    return { success: "Saved." };
  });
  refresh();
  return result;
}

/* Campaigns */

const campaignSchema = z.object({
  name: text(80).min(3, "Give the campaign a name."),
  body: text(600).min(20, "Write the message; it is too short."),
});

/** Saves the message and the people it is for. Sending is done one person at a time. */
export async function addCampaign(_: CrmState, form: FormData): Promise<CrmState> {
  const user = await requireModule("crm", ["ADMIN"]);
  const raw = Object.fromEntries(form) as Record<string, string>;
  const parsed = campaignSchema.safeParse(raw);
  if (!parsed.success) return { error: parsed.error.issues[0].message, values: raw };
  const audience = parseAudience(raw);
  const people = await db.patient.findMany({ where: audienceWhere(audience), select: { id: true }, orderBy: { number: "asc" }, take: CAMPAIGN_LIMIT + 1 });
  if (people.length === 0) return { error: "Nobody in this group has agreed to such messages.", values: raw };
  if (people.length > CAMPAIGN_LIMIT) return { error: `This group has more than ${CAMPAIGN_LIMIT} people. Choose a smaller one.`, values: raw };
  const words = await describeAudience(audience);
  const saved = await db.$transaction(async (tx) => {
    const campaign = await tx.campaign.create({
      data: { ...parsed.data, audience: words, madeById: user.id, recipients: { createMany: { data: people.map((person) => ({ patientId: person.id })) } } },
    });
    await writeAudit(tx, { userId: user.id, action: "campaign.add", entity: "Campaign", entityId: campaign.id, details: { ...parsed.data, audience: words, people: people.length } });
    return campaign;
  });
  refresh();
  redirect(`/crm/campaigns/${saved.id}`);
}

/* Referrals */

const referrerSchema = z.object({
  id: maybeId,
  name: text(100).min(2, "Enter the name."),
  kind: z.enum(REFERRER_KINDS, "Choose what kind of referrer this is."),
  phone: optionalPhone,
  note: text(300),
});

export async function saveReferrer(_: CrmState, form: FormData): Promise<CrmState> {
  const user = await requireModule("crm");
  const raw = Object.fromEntries(form) as Record<string, string>;
  const parsed = referrerSchema.safeParse(raw);
  if (!parsed.success) return { error: parsed.error.issues[0].message, values: raw };
  const { id: referrerId, note, ...rest } = parsed.data;
  const same = await db.referrer.findFirst({ where: { name: { equals: rest.name, mode: "insensitive" }, kind: rest.kind, ...(referrerId && { id: { not: referrerId } }) } });
  if (same) return { error: `${same.name} is already on the list${same.active ? "" : ", switched off"}.`, values: raw };
  if (referrerId && !(await db.referrer.findUnique({ where: { id: referrerId } }))) return { error: "This entry could not be found." };
  const data = { ...rest, note: note || null, ...(referrerId && { active: raw.active === "on" }) };
  await db.$transaction(async (tx) => {
    const saved = referrerId ? await tx.referrer.update({ where: { id: referrerId }, data }) : await tx.referrer.create({ data });
    await writeAudit(tx, { userId: user.id, action: referrerId ? "referrer.update" : "referrer.add", entity: "Referrer", entityId: saved.id, details: data });
  });
  refresh();
  return { success: referrerId ? "Saved." : `${rest.name} added.` };
}

/* Automatic WhatsApp */

const templateName = z.string().trim().max(200).refine((v) => v === "" || /^[a-z0-9_]+$/.test(v), "Template names use only small letters, numbers and _.");

export async function saveAutoSettings(_: CrmState, form: FormData): Promise<CrmState> {
  const user = await requireModule("crm", ["ADMIN"]);
  const raw = Object.fromEntries(form) as Record<string, string>;
  const parsed = z.object({ autoReminderTemplate: templateName, autoFeedbackTemplate: templateName }).safeParse(raw);
  if (!parsed.success) return { error: parsed.error.issues[0].message, values: raw };
  const { autoReminderTemplate, autoFeedbackTemplate } = parsed.data;
  const autoReminders = raw.autoReminders === "on";
  const autoFeedback = raw.autoFeedback === "on";
  if ((autoReminders && !autoReminderTemplate) || (autoFeedback && !autoFeedbackTemplate)) {
    return { error: "Enter the approved template's name before switching it on.", values: raw };
  }
  const data = { autoReminders, autoFeedback, autoReminderTemplate: autoReminderTemplate || null, autoFeedbackTemplate: autoFeedbackTemplate || null };
  await db.$transaction(async (tx) => {
    await tx.hospitalSettings.upsert({ where: { id: 1 }, create: { id: 1, ...data }, update: data });
    await writeAudit(tx, { userId: user.id, action: "settings.auto-messages", entity: "HospitalSettings", entityId: "1", details: data });
  });
  refresh();
  return { success: "Saved." };
}

/** Sends one approved template with made-up details, to check that Wati is set up. */
export async function sendTestMessage(_: CrmState, form: FormData): Promise<CrmState> {
  const user = await requireModule("crm", ["ADMIN"]);
  const raw = Object.fromEntries(form) as Record<string, string>;
  const parsed = z.object({ phone, kind: z.enum(["REMINDER", "FEEDBACK"]) }).safeParse(raw);
  if (!parsed.success) return { error: parsed.error.issues[0].message, values: raw };
  if (!watiReady()) return { error: "The Wati key is not set yet.", values: raw };
  const settings = await db.hospitalSettings.findUnique({ where: { id: 1 } });
  const template = parsed.data.kind === "REMINDER" ? settings?.autoReminderTemplate : settings?.autoFeedbackTemplate;
  if (!template) return { error: "Save the template's name first.", values: raw };
  const result = await sendWati({ template, phone: parsed.data.phone, values: await sampleTemplate(parsed.data.kind), reference: `test-${Date.now()}` });
  await writeAudit(db, { userId: user.id, action: "settings.test-message", entity: "HospitalSettings", entityId: "1", details: { kind: parsed.data.kind, result: result.status } });
  if (result.status === "ACCEPTED") return { success: "Wati accepted it. Check that the message arrives on that phone.", values: raw };
  return { error: result.error, values: raw };
}
