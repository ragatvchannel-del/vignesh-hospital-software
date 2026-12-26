"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { ROLES } from "@/config/roles";
import { Prisma } from "@/generated/prisma/client";
import { writeAudit } from "@/lib/audit";
import { db } from "@/lib/db";
import { hashPassword } from "@/lib/password";
import { requireModule } from "@/lib/session";
import { SYSTEM_USERNAMES } from "@/features/consultation/rules";

export type StaffFormState =
  | { error?: string; success?: string; values?: Record<string, string> }
  | undefined;

const password = z.string().min(8, "Use at least 8 characters for the temporary password.").max(200);
const role = z.enum(ROLES, "Choose a role.");

const name = z.string().trim().min(2, "Enter the full name.").max(100, "The name is too long.");
const phone = z
  .string()
  .trim()
  .regex(/^(\+?[0-9 ]{10,15})?$/, "Enter a valid phone number, or leave it empty.");

const addSchema = z.object({
  name,
  username: z
    .string()
    .trim()
    .toLowerCase()
    .regex(/^[a-z0-9._-]{3,30}$/, "Username: 3 to 30 letters, numbers, dots, dashes or underscores."),
  phone,
  role,
  password,
});

export async function addStaff(_: StaffFormState, form: FormData): Promise<StaffFormState> {
  const admin = await requireModule("staff");
  const text = (key: string) => String(form.get(key) ?? "");
  const values = { name: text("name"), username: text("username"), phone: text("phone"), role: text("role") };
  const parsed = addSchema.safeParse({ ...values, password: text("password") });
  if (!parsed.success) return { error: parsed.error.issues[0].message, values };

  const { password: plain, phone, ...data } = parsed.data;
  const passwordHash = await hashPassword(plain);
  try {
    await db.$transaction(async (tx) => {
      const user = await tx.user.create({ data: { ...data, phone: phone || null, passwordHash } });
      await writeAudit(tx, {
        userId: admin.id, action: "staff.add", entity: "User", entityId: user.id, details: data,
      });
    });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      return { error: `The username "${data.username}" is already taken.`, values };
    }
    throw error;
  }
  revalidatePath("/staff");
  return { success: `${data.name} can now sign in as "${data.username}".` };
}

/** The software's own disabled account must never be switched on or given a password. */
const isSystemAccount = async (id: string) =>
  Boolean(await db.user.findFirst({ where: { id, username: { in: SYSTEM_USERNAMES } }, select: { id: true } }));

const detailsSchema = z.object({
  id: z.string().min(1),
  name,
  phone,
  speciality: z.string().trim().max(80, "The speciality is too long."),
});

/** Corrects a person's name, phone and, for doctors, speciality. Admins can do this for themselves too. */
export async function updateDetails(_: StaffFormState, form: FormData): Promise<StaffFormState> {
  const admin = await requireModule("staff");
  const text = (key: string) => String(form.get(key) ?? "");
  const values = { name: text("name"), phone: text("phone"), speciality: text("speciality") };
  const parsed = detailsSchema.safeParse({ ...values, id: text("id") });
  if (!parsed.success) return { error: parsed.error.issues[0].message, values };
  const { id, speciality, ...data } = parsed.data;
  if (await isSystemAccount(id)) return { error: "This account is used by the software and cannot be changed." };

  const found = await db.$transaction(async (tx) => {
    const person = await tx.user.findUnique({
      where: { id }, select: { role: true, name: true, phone: true, speciality: true },
    });
    if (!person) return false;
    const { role: currentRole, ...before } = person;
    const after = {
      name: data.name,
      phone: data.phone || null,
      speciality: currentRole === "DOCTOR" ? speciality || null : before.speciality,
    };
    await tx.user.update({ where: { id }, data: after });
    await writeAudit(tx, {
      userId: admin.id, action: "staff.details", entity: "User", entityId: id, details: { before, after },
    });
    return true;
  });
  if (!found) return { error: "This person could not be found.", values };
  // The name is shown all over the software and on the booking page.
  revalidatePath("/", "layout");
  return { success: "Details saved." };
}

const updateSchema = z.object({ id: z.string().min(1), role, active: z.enum(["true", "false"]) });

export async function updateStaff(_: StaffFormState, form: FormData): Promise<StaffFormState> {
  const admin = await requireModule("staff");
  const parsed = updateSchema.safeParse(Object.fromEntries(form));
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const { id } = parsed.data;
  // This also guarantees at least one working admin always remains.
  if (id === admin.id) return { error: "You cannot change your own role or status." };
  if (await isSystemAccount(id)) return { error: "This account is used by the software and cannot be changed." };

  const next = { role: parsed.data.role, active: parsed.data.active === "true" };
  await db.$transaction(async (tx) => {
    const before = await tx.user.findUniqueOrThrow({ where: { id }, select: { role: true, active: true } });
    await tx.user.update({ where: { id }, data: next });
    if (!next.active) await tx.session.deleteMany({ where: { userId: id } });
    await writeAudit(tx, {
      userId: admin.id, action: "staff.update", entity: "User", entityId: id, details: { before, after: next },
    });
  });
  revalidatePath("/staff");
  return { success: "Saved." };
}

const resetSchema = z.object({ id: z.string().min(1), password });

export async function resetPassword(_: StaffFormState, form: FormData): Promise<StaffFormState> {
  const admin = await requireModule("staff");
  const parsed = resetSchema.safeParse(Object.fromEntries(form));
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const { id } = parsed.data;
  if (id === admin.id) return { error: "Change your own password from My account." };
  if (await isSystemAccount(id)) return { error: "This account is used by the software and cannot be changed." };

  const passwordHash = await hashPassword(parsed.data.password);
  await db.$transaction(async (tx) => {
    await tx.user.update({
      where: { id },
      data: { passwordHash, mustChangePassword: true, failedLogins: 0, lockedUntil: null },
    });
    await tx.session.deleteMany({ where: { userId: id } });
    await writeAudit(tx, { userId: admin.id, action: "staff.password-reset", entity: "User", entityId: id });
  });
  return { success: "Password reset. They must change it at next sign-in." };
}
