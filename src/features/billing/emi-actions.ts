"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { after } from "next/server";
import { z } from "zod";
import { writeAudit } from "@/lib/audit";
import { dayToDb, isDay, today } from "@/lib/dates";
import { db } from "@/lib/db";
import { requireModule } from "@/lib/session";
import { tenDigits } from "@/features/crm/rules";
import { stopMandatesOfPlan } from "./autopay";
import { buildSchedule, planProblem } from "./emi";
import { parseMoney } from "./money";
import { billScope } from "./queries";
import { billNumber, MANAGER_ROLES, METHODS } from "./rules";

export type EmiState = { error?: string; success?: string; values?: Record<string, string> } | undefined;

const planSchema = z.object({
  billId: z.string().min(1).max(50),
  down: z.string().transform((value, ctx) => {
    if (value.trim() === "") return 0;
    const paise = parseMoney(value);
    if (paise === null) ctx.addIssue({ code: "custom", message: "Enter the down payment such as 500 or 500.50, or leave it empty." });
    return paise ?? 0;
  }),
  method: z.enum(METHODS),
  reference: z.string().trim().max(60),
  count: z.coerce.number().int(),
  firstDue: z.string().refine(isDay, "Choose the first due date."),
  phone: z.string().trim().max(20),
  note: z.string().trim().max(200, "Keep the note under 200 characters."),
});

/** Splits what is due on a bill into monthly instalments, after an optional down payment. */
export async function createEmiPlan(_: EmiState, form: FormData): Promise<EmiState> {
  const user = await requireModule("billing", MANAGER_ROLES);
  const raw = Object.fromEntries(form) as Record<string, string>;
  const parsed = planSchema.safeParse(raw);
  if (!parsed.success) return { error: parsed.error.issues[0].message, values: raw };
  const { billId, down, method, reference, count, firstDue, note } = parsed.data;
  const phone = parsed.data.phone ? tenDigits(parsed.data.phone) : null;
  if (parsed.data.phone && !phone) return { error: "Enter a 10-digit phone number for reminders, or leave it empty.", values: raw };

  const result = await db.$transaction(async (tx) => {
    // Locks the bill, so a payment or a second plan cannot slip in meanwhile.
    await tx.$queryRaw`SELECT "id" FROM "Bill" WHERE "id" = ${billId} FOR UPDATE`;
    const bill = await tx.bill.findFirst({ where: { AND: [{ id: billId }, billScope(user.role)] } });
    if (!bill) return { error: "This bill could not be found." };
    if (bill.cancelledAt) return { error: "This bill is cancelled." };
    const live = await tx.emiPlan.count({ where: { billId, cancelledAt: null } });
    if (live) return { error: "This bill already has an instalment plan." };
    const due = bill.totalPaise - bill.paidPaise;
    if (due <= 0) return { error: "Nothing is due on this bill." };
    const problem = planProblem({ duePaise: due, downPaise: down, count, firstDue, today: today() });
    if (problem) return { error: problem };

    if (down > 0) {
      await tx.payment.create({
        data: { billId, amountPaise: down, method, reference: reference || "Down payment", takenById: user.id },
      });
      await tx.bill.update({ where: { id: billId }, data: { paidPaise: { increment: down } } });
    }
    const financedPaise = due - down;
    const schedule = buildSchedule(financedPaise, count, firstDue);
    const plan = await tx.emiPlan.create({
      data: {
        billId, paidBeforePaise: bill.paidPaise + down, financedPaise,
        phone: phone ?? bill.customerPhone, note: note || null, madeById: user.id,
        instalments: { create: schedule.map((row) => ({ number: row.number, dueOn: dayToDb(row.dueOn), amountPaise: row.amountPaise })) },
      },
    });
    await writeAudit(tx, {
      userId: user.id, action: "emi.create", entity: "EmiPlan", entityId: plan.id,
      details: { bill: billNumber(bill), downPaise: down, financedPaise, count, firstDue, amounts: schedule.map((row) => row.amountPaise) },
    });
    return { ok: true as const };
  });
  if ("error" in result) return { ...result, values: raw };
  revalidatePath("/billing", "layout");
  redirect(`/billing/${billId}?done=emi`);
}

const cancelSchema = z.object({
  planId: z.string().min(1).max(50),
  reason: z.string().trim().min(3, "Enter why the plan is stopped.").max(200),
});

/** Stops a plan. What has been paid stays on the bill; the rest is simply due on the bill again. */
export async function cancelEmiPlan(_: EmiState, form: FormData): Promise<EmiState> {
  const user = await requireModule("billing", MANAGER_ROLES);
  const parsed = cancelSchema.safeParse(Object.fromEntries(form));
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const { planId, reason } = parsed.data;
  const plan = await db.emiPlan.findFirst({ where: { id: planId, bill: billScope(user.role) }, select: { billId: true } });
  if (!plan) return { error: "This plan could not be found." };
  const error = await db.$transaction(async (tx) => {
    const { count } = await tx.emiPlan.updateMany({
      where: { id: planId, cancelledAt: null },
      data: { cancelledAt: new Date(), cancelReason: reason, cancelledById: user.id },
    });
    if (count === 0) return "This plan is already stopped.";
    await writeAudit(tx, { userId: user.id, action: "emi.cancel", entity: "EmiPlan", entityId: planId, details: { reason } });
    return null;
  });
  if (error) return { error };
  after(() => stopMandatesOfPlan(planId));
  revalidatePath("/billing", "layout");
  redirect(`/billing/${plan.billId}?done=emi-stopped`);
}
