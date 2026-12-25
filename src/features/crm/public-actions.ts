"use server";

import { revalidatePath } from "next/cache";
import { after } from "next/server";
import { z } from "zod";
import { getSettings } from "@/features/billing/queries";
import { addDays, dayToDb, startOfDay, today } from "@/lib/dates";
import { db } from "@/lib/db";
import { emailReady, sendEmail } from "@/lib/email";
import { siteUrl } from "@/lib/site";
import { FEEDBACK_DAYS, INTERESTS, LOW_RATING, RATING_LABELS, tenDigits } from "./rules";
import { crmSystemUserId } from "./system-user";

/** Forms anyone can open without signing in. Nothing about a patient is ever sent back. */
export type PublicState = { error?: string; done?: boolean; values?: Record<string, string> } | undefined;

const text = (max: number) => z.string().trim().max(max, `Keep this under ${max} characters.`);

const PER_PHONE = 3;
const PER_DAY = 100;

const enquirySchema = z.object({
  name: text(100).min(2, "Enter your name."),
  phone: z.string().transform((value, ctx) => {
    const digits = tenDigits(value);
    if (!digits || !/^[6-9]/.test(digits)) ctx.addIssue({ code: "custom", message: "Enter a 10-digit mobile number." });
    return digits ?? "";
  }),
  interest: z.enum(INTERESTS, "Choose what you want to ask about."),
  details: text(1000),
  consent: z.literal("yes", "Please tick the box so we may call you back."),
});

export async function sendEnquiry(_: PublicState, form: FormData): Promise<PublicState> {
  const values = Object.fromEntries([...form].filter(([key, value]) => typeof value === "string" && !key.startsWith("$"))) as Record<string, string>;
  // People cannot see this box; programs that fill in every box do.
  if (values.fax) return { done: true };
  const parsed = enquirySchema.safeParse({ details: "", ...values });
  if (!parsed.success) return { error: parsed.error.issues[0].message, values };
  const { name, phone, interest, details } = parsed.data;
  const since = { source: "WEBSITE" as const, createdAt: { gte: startOfDay(today()) } };
  const [samePhone, all] = await Promise.all([db.enquiry.count({ where: { ...since, phone } }), db.enquiry.count({ where: since })]);
  if (samePhone >= PER_PHONE) return { error: "We already have your enquiry and will call you. For anything urgent, please call the hospital.", values };
  if (all >= PER_DAY) return { error: "We cannot take more enquiries here today. Please call the hospital.", values };

  const id = await db.$transaction(async (tx) => {
    const userId = await crmSystemUserId(tx);
    const saved = await tx.enquiry.create({ data: { name, phone, interest, details: details || null, source: "WEBSITE", madeById: userId } });
    await tx.followUp.create({ data: { enquiryId: saved.id, purpose: "ENQUIRY", dueDate: dayToDb(today()), note: "Asked on the website", madeById: userId } });
    return saved.id;
  });
  revalidatePath("/crm", "layout");

  const origin = await siteUrl();
  after(async () => {
    const settings = await getSettings();
    if (!settings.email || !emailReady()) return;
    const link = `${origin}/crm/enquiries/${id}`;
    // Only a link: what the person asked about stays inside the software.
    await sendEmail({
      to: settings.email,
      subject: "New website enquiry",
      text: `Someone sent an enquiry on the website. Open it to call them back:\n${link}`,
      html: `<p>Someone sent an enquiry on the website.</p><p><a href="${link}">Open the enquiry</a> to call them back.</p>`,
      idempotencyKey: `website-enquiry-${id}`,
    }).catch((error) => console.error(`Enquiry alert for ${id} was not sent:`, error instanceof Error ? error.message : error));
  });
  return { done: true };
}

const feedbackSchema = z.object({
  code: z.string().min(10).max(50),
  rating: z.coerce.number("Choose a rating.").int().min(1, "Choose a rating.").max(5, "Choose a rating."),
  comment: text(1000),
});

export async function sendFeedback(_: PublicState, form: FormData): Promise<PublicState> {
  const values = { code: String(form.get("code") ?? ""), rating: String(form.get("rating") ?? ""), comment: String(form.get("comment") ?? "") };
  const parsed = feedbackSchema.safeParse(values);
  if (!parsed.success) return { error: parsed.error.issues[0].message, values };
  const { code, rating, comment } = parsed.data;
  const saved = await db.$transaction(async (tx) => {
    // Only the first answer counts, even if the button is pressed twice.
    const { count } = await tx.feedback.updateMany({
      where: { code, submittedAt: null, createdAt: { gte: startOfDay(addDays(today(), -FEEDBACK_DAYS)) } },
      data: { rating, comment: comment || null, submittedAt: new Date() },
    });
    if (count === 0) return false;
    if (rating > LOW_RATING) return true;
    const feedback = await tx.feedback.findUniqueOrThrow({ where: { code }, include: { patient: { select: { name: true, phone: true } } } });
    await tx.complaint.create({
      data: {
        name: feedback.patient.name, phone: feedback.patient.phone, area: "OTHER", feedbackId: feedback.id, patientId: feedback.patientId, appointmentId: feedback.appointmentId,
        details: `Rated the visit ${rating} of 5 (${RATING_LABELS[rating].toLowerCase()}).${comment ? `\n${comment}` : " No comment was written."}`,
        madeById: await crmSystemUserId(tx),
      },
    });
    return true;
  });
  if (!saved) return { error: "This link has already been used or is too old. Please call the hospital to tell us more." };
  revalidatePath("/crm", "layout");
  return { done: true };
}
