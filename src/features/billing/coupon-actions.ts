"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { Prisma } from "@/generated/prisma/client";
import { tenDigits } from "@/features/crm/rules";
import { writeAudit } from "@/lib/audit";
import { dayToDb, isDay, today } from "@/lib/dates";
import { db } from "@/lib/db";
import { requireModule } from "@/lib/session";
import { usableCoupon, usesOf } from "./coupon-check";
import { isCode, normalizeCode, type CouponRule } from "./coupons";
import { MAX_BILL_PAISE, parseMoney } from "./money";
import { DEPARTMENTS, departmentsFor, MANAGER_ROLES } from "./rules";

export type CouponState = { error?: string; success?: string; values?: Record<string, string> } | undefined;

const text = (max: number) => z.string().trim().max(max, `Keep this under ${max} characters.`);

/** "12" or "12.5" percent to hundredths of a percent. */
function parsePercent(value: string) {
  const match = /^(\d{1,3})(?:\.(\d{1,2}))?$/.exec(value.trim().replace(/%$/, ""));
  return match ? Number(match[1]) * 100 + Number((match[2] ?? "").padEnd(2, "0")) : null;
}
const optionalCount = (value: string) => {
  if (value.trim() === "") return null;
  const number = Number(value);
  return Number.isInteger(number) && number >= 1 && number <= 1_000_000 ? number : NaN;
};

export async function saveCoupon(_: CouponState, form: FormData): Promise<CouponState> {
  const user = await requireModule("billing", MANAGER_ROLES);
  const values = Object.fromEntries([...form].filter(([key, value]) => key !== "departments" && typeof value === "string")) as Record<string, string>;
  const departments = [...new Set(form.getAll("departments").map(String))].filter((d) => (DEPARTMENTS as string[]).includes(d)) as typeof DEPARTMENTS;
  values.departments = departments.join(",");
  const fail = (error: string): CouponState => ({ error, values });

  const id = values.id || null;
  const code = normalizeCode(values.code ?? "");
  if (!isCode(code)) return fail("The code needs 3 to 20 letters or numbers, such as DIWALI10.");
  const title = text(80).safeParse(values.title ?? "");
  if (!title.success || title.data.length < 3) return fail("Give the coupon a title customers understand, such as Diwali offer.");
  const kind = values.kind === "FLAT" ? "FLAT" : "PERCENT";

  const value = kind === "PERCENT" ? parsePercent(values.value ?? "") : parseMoney(values.value ?? "");
  if (value === null || value <= 0) return fail(kind === "PERCENT" ? "Enter the percent off, such as 10." : "Enter the amount off, such as 50.");
  if (kind === "PERCENT" && value > 10_000) return fail("A percent off cannot be more than 100.");
  if (kind === "FLAT" && value > MAX_BILL_PAISE) return fail("The amount off is too large.");

  const maxDiscountPaise = kind === "PERCENT" && values.maxDiscount?.trim() ? parseMoney(values.maxDiscount) : null;
  if (kind === "PERCENT" && values.maxDiscount?.trim() && !maxDiscountPaise) return fail("Enter the most it can take off, such as 200, or leave it empty.");
  const minBillPaise = values.minBill?.trim() ? parseMoney(values.minBill) : 0;
  if (minBillPaise === null) return fail("Enter the minimum bill as an amount, such as 500, or leave it empty.");
  if (departments.length === 0) return fail("Tick at least one department.");

  if (!isDay(values.startsOn)) return fail("Choose the first day it can be used.");
  const endsOn = values.endsOn?.trim() ? values.endsOn : null;
  if (endsOn !== null && !isDay(endsOn)) return fail("Choose a valid last day, or leave it empty.");
  if (endsOn && endsOn < values.startsOn) return fail("The last day is before the first day.");
  if (!id && endsOn && endsOn < today()) return fail("The last day has already passed.");

  const maxUses = optionalCount(values.maxUses ?? "");
  const usesPerCustomer = optionalCount(values.usesPerCustomer ?? "");
  if (Number.isNaN(maxUses) || Number.isNaN(usesPerCustomer)) return fail("Use limits must be whole numbers of 1 or more, or empty.");
  const phone = values.phone?.trim() ? tenDigits(values.phone) : null;
  if (values.phone?.trim() && !phone) return fail("Enter a 10-digit phone number, or leave it empty for everyone.");
  const active = values.active === undefined ? true : values.active === "true";

  const data = {
    code, title: title.data, kind, value, maxDiscountPaise, minBillPaise, departments,
    startsOn: dayToDb(values.startsOn), endsOn: endsOn ? dayToDb(endsOn) : null, maxUses, usesPerCustomer, phone, active,
  } as const;

  try {
    if (id) {
      const before = await db.coupon.findUnique({ where: { id } });
      if (!before) return fail("This coupon could not be found.");
      // Once used, the offer stays as customers saw it.
      if ((await usesOf(db, id)) > 0 && (before.code !== code || before.kind !== kind || before.value !== value)) {
        return fail("This coupon has been used, so its code and discount cannot change. Switch it off and make a new one.");
      }
      await db.$transaction(async (tx) => {
        await tx.coupon.update({ where: { id }, data });
        await writeAudit(tx, { userId: user.id, action: "coupon.update", entity: "Coupon", entityId: id, details: { code, active } });
      });
      revalidatePath("/billing/coupons", "layout");
      return { success: "Saved. Bills already made keep their discount." };
    }
    const saved = await db.$transaction(async (tx) => {
      const coupon = await tx.coupon.create({ data: { ...data, createdById: user.id } });
      await writeAudit(tx, { userId: user.id, action: "coupon.add", entity: "Coupon", entityId: coupon.id, details: { code, kind, value } });
      return coupon;
    });
    revalidatePath("/billing/coupons", "layout");
    redirect(`/billing/coupons/${saved.id}?added=1`);
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") return fail(`The code ${code} is already used by another coupon.`);
    throw error;
  }
}

const checkSchema = z.object({
  code: z.string().max(40),
  department: z.enum(DEPARTMENTS),
  patientId: z.string().max(50).nullable(),
  phone: z.string().max(20),
});

/** Called by the bill form's Apply button. The bill is checked again when it is saved. */
export async function checkCoupon(input: z.input<typeof checkSchema>): Promise<{ rule: CouponRule } | { error: string }> {
  const user = await requireModule("billing");
  const parsed = checkSchema.safeParse(input);
  if (!parsed.success) return { error: "Enter a coupon code." };
  const { code, department, patientId } = parsed.data;
  if (!normalizeCode(code)) return { error: "Enter a coupon code." };
  if (!departmentsFor(user.role).includes(department)) return { error: "You cannot bill for this department." };
  const patient = patientId ? await db.patient.findUnique({ where: { id: patientId }, select: { phone: true } }) : null;
  const result = await usableCoupon(db, {
    code, department, patientId: patient ? patientId : null, phone: patient?.phone ?? tenDigits(parsed.data.phone),
  });
  if ("error" in result) return result;
  const { coupon } = result;
  return {
    rule: {
      code: coupon.code, title: coupon.title, kind: coupon.kind, value: coupon.value,
      maxDiscountPaise: coupon.maxDiscountPaise, minBillPaise: coupon.minBillPaise,
    },
  };
}
