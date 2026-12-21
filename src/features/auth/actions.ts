"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import { writeAudit } from "@/lib/audit";
import { db } from "@/lib/db";
import { hashPassword, verifyPassword } from "@/lib/password";
import { createSession, endSession, requireSignedIn } from "@/lib/session";

export type FormState = { error?: string; username?: string } | undefined;

const MAX_FAILURES = 5;
const LOCK_MINUTES = 15;

const loginSchema = z.object({
  username: z.string().trim().toLowerCase().min(1).max(50),
  password: z.string().min(1).max(200),
});

export async function login(_: FormState, form: FormData): Promise<FormState> {
  const parsed = loginSchema.safeParse(Object.fromEntries(form));
  if (!parsed.success) return { error: "Enter your username and password." };
  const { username, password } = parsed.data;
  const wrong = { error: "The username or password is incorrect.", username };

  const user = await db.user.findUnique({ where: { username } });
  if (!user || !user.active) {
    await hashPassword(password); // take the same time as a real check
    return wrong;
  }
  if (user.lockedUntil && user.lockedUntil > new Date()) {
    return { error: `Too many attempts. Try again in ${LOCK_MINUTES} minutes or ask an admin to reset your password.`, username };
  }

  if (!(await verifyPassword(password, user.passwordHash))) {
    const { failedLogins } = await db.user.update({
      where: { id: user.id },
      data: { failedLogins: { increment: 1 } },
      select: { failedLogins: true },
    });
    if (failedLogins >= MAX_FAILURES) {
      await db.user.update({
        where: { id: user.id },
        data: { failedLogins: 0, lockedUntil: new Date(Date.now() + LOCK_MINUTES * 60_000) },
      });
    }
    return wrong;
  }

  await db.user.update({ where: { id: user.id }, data: { failedLogins: 0, lockedUntil: null } });
  await createSession(user.id);
  redirect(user.mustChangePassword ? "/account" : "/dashboard");
}

export async function logout() {
  await endSession();
  redirect("/login");
}

const passwordSchema = z
  .object({
    current: z.string().min(1, "Enter your current password.").max(200),
    next: z.string().min(8, "Use at least 8 characters for the new password.").max(200),
    confirm: z.string(),
  })
  .refine((v) => v.next === v.confirm, "The two new passwords do not match.")
  .refine((v) => v.next !== v.current, "Choose a password different from the current one.");

export async function changePassword(_: FormState, form: FormData): Promise<FormState> {
  const user = await requireSignedIn();
  const parsed = passwordSchema.safeParse(Object.fromEntries(form));
  if (!parsed.success) return { error: parsed.error.issues[0].message };

  const { passwordHash } = await db.user.findUniqueOrThrow({
    where: { id: user.id },
    select: { passwordHash: true },
  });
  if (!(await verifyPassword(parsed.data.current, passwordHash))) {
    return { error: "The current password is incorrect." };
  }

  const newHash = await hashPassword(parsed.data.next);
  await db.$transaction(async (tx) => {
    await tx.user.update({
      where: { id: user.id },
      data: { passwordHash: newHash, mustChangePassword: false },
    });
    await tx.session.deleteMany({ where: { userId: user.id } });
    await writeAudit(tx, { userId: user.id, action: "password.change", entity: "User", entityId: user.id });
  });
  await createSession(user.id); // signs out every other device
  redirect("/dashboard");
}
