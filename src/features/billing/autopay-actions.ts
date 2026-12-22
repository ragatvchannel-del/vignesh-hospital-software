"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { writeAudit } from "@/lib/audit";
import { db } from "@/lib/db";
import { requireModule } from "@/lib/session";
import { siteUrl } from "@/lib/site";
import { runAutopay, startMandate, stopMandate } from "./autopay";
import { billScope, getSettings } from "./queries";
import { MANAGER_ROLES } from "./rules";

export type AutopayState = { error?: string } | undefined;

const startSchema = z.object({
  planId: z.string().min(1).max(50),
  email: z.union([z.literal(""), z.email("Enter a valid email address, or leave it empty.").max(100)]),
});

/** Makes the mandate at Cashfree; the customer then approves it from the link. */
export async function startAutopay(_: AutopayState, form: FormData): Promise<AutopayState> {
  const user = await requireModule("billing", MANAGER_ROLES);
  const parsed = startSchema.safeParse(Object.fromEntries(form));
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const email = parsed.data.email || (await getSettings()).email;
  if (!email) return { error: "Cashfree needs an email address. Enter the customer's, or add the hospital's email in Bill settings." };
  const result = await startMandate({
    planId: parsed.data.planId, userId: user.id, email, returnBase: await siteUrl(), scope: billScope(user.role),
  });
  if ("error" in result) return { error: result.error };
  const plan = await db.emiPlan.findUniqueOrThrow({ where: { id: parsed.data.planId }, select: { billId: true } });
  revalidatePath("/billing", "layout");
  redirect(`/billing/${plan.billId}?done=autopay`);
}

const billSchema = z.object({ billId: z.string().min(1).max(50) });

/** Asks Cashfree for news on this bill's mandates now, rather than waiting for the regular check. */
export async function checkAutopay(_: AutopayState, form: FormData): Promise<AutopayState> {
  const user = await requireModule("billing");
  const parsed = billSchema.safeParse(Object.fromEntries(form));
  if (!parsed.success) return { error: "This bill could not be found." };
  const mandates = await db.autopayMandate.findMany({
    where: { plan: { billId: parsed.data.billId, bill: billScope(user.role) } },
    select: { id: true },
  });
  try {
    await runAutopay({ force: true, mandateIds: mandates.map((m) => m.id) });
  } catch {
    return { error: "Cashfree could not be reached. Try again in a minute." };
  }
  revalidatePath("/billing", "layout");
  redirect(`/billing/${parsed.data.billId}?done=autopay-checked`);
}

const stopSchema = z.object({ mandateId: z.string().min(1).max(50) });

export async function stopAutopay(_: AutopayState, form: FormData): Promise<AutopayState> {
  const user = await requireModule("billing", MANAGER_ROLES);
  const parsed = stopSchema.safeParse(Object.fromEntries(form));
  if (!parsed.success) return { error: "This AutoPay could not be found." };
  const mandate = await db.autopayMandate.findFirst({
    where: { id: parsed.data.mandateId, plan: { bill: billScope(user.role) } },
    select: { id: true, plan: { select: { billId: true } } },
  });
  if (!mandate) return { error: "This AutoPay could not be found." };
  await stopMandate(mandate.id);
  await db.$transaction((tx) => writeAudit(tx, { userId: user.id, action: "autopay.stop", entity: "AutopayMandate", entityId: mandate.id }));
  revalidatePath("/billing", "layout");
  redirect(`/billing/${mandate.plan.billId}?done=autopay-stopped`);
}
