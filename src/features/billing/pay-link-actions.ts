"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { tenDigits } from "@/features/crm/rules";
import { writeAudit } from "@/lib/audit";
import { db } from "@/lib/db";
import { requireModule } from "@/lib/session";
import { siteUrl } from "@/lib/site";
import { parseMoney } from "./money";
import { cancelLink, runPayLinks, startLink } from "./pay-links";
import { billScope } from "./queries";

export type PayLinkState = { error?: string } | undefined;

const startSchema = z.object({
  billId: z.string().min(1).max(50),
  amount: z.string().trim().min(1, "Enter the amount."),
  phone: z.string().trim().min(1, "Enter the customer's mobile number."),
});

/** Makes a Cashfree payment page for this bill, to send to the customer. */
export async function makePayLink(_: PayLinkState, form: FormData): Promise<PayLinkState> {
  const user = await requireModule("billing");
  const parsed = startSchema.safeParse(Object.fromEntries(form));
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const amountPaise = parseMoney(parsed.data.amount);
  if (amountPaise === null || amountPaise <= 0) return { error: "Enter the amount in rupees, like 2500 or 2500.50." };
  const phone = tenDigits(parsed.data.phone);
  if (!phone) return { error: "Enter a 10-digit mobile number." };
  const result = await startLink({
    billId: parsed.data.billId, amountPaise, phone, userId: user.id, returnBase: await siteUrl(), scope: billScope(user.role),
  });
  if ("error" in result) return { error: result.error };
  revalidatePath("/billing", "layout");
  redirect(`/billing/${parsed.data.billId}?done=link`);
}

const billSchema = z.object({ billId: z.string().min(1).max(50) });

/** Asks Cashfree about this bill's open links now. */
export async function checkPayLinks(_: PayLinkState, form: FormData): Promise<PayLinkState> {
  const user = await requireModule("billing");
  const parsed = billSchema.safeParse(Object.fromEntries(form));
  if (!parsed.success) return { error: "This bill could not be found." };
  const links = await db.paymentLink.findMany({
    where: { billId: parsed.data.billId, bill: billScope(user.role) },
    select: { id: true },
  });
  try {
    await runPayLinks({ force: true, linkIds: links.map((l) => l.id) });
  } catch {
    return { error: "Cashfree could not be reached. Try again in a minute." };
  }
  revalidatePath("/billing", "layout");
  redirect(`/billing/${parsed.data.billId}?done=link-checked`);
}

const linkSchema = z.object({ linkId: z.string().min(1).max(50) });

export async function cancelPayLink(_: PayLinkState, form: FormData): Promise<PayLinkState> {
  const user = await requireModule("billing");
  const parsed = linkSchema.safeParse(Object.fromEntries(form));
  if (!parsed.success) return { error: "This link could not be found." };
  const link = await db.paymentLink.findFirst({ where: { id: parsed.data.linkId, bill: billScope(user.role) }, select: { id: true, billId: true } });
  if (!link) return { error: "This link could not be found." };
  let status: string;
  try {
    status = await cancelLink(link.id);
  } catch {
    return { error: "Cashfree could not be reached. Try again in a minute." };
  }
  await db.$transaction((tx) => writeAudit(tx, { userId: user.id, action: "paylink.cancel", entity: "PaymentLink", entityId: link.id, details: { status } }));
  revalidatePath("/billing", "layout");
  redirect(`/billing/${link.billId}?done=${status === "PAID" ? "link-paid" : status === "TERMINATED" || status === "TERMINATION_REQUESTED" ? "link-cancelled" : "link-checked"}`);
}
