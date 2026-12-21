import "server-only";
import { createHash, randomBytes } from "node:crypto";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { cache } from "react";
import { canOpen, type ModuleKey } from "@/config/modules";
import type { Role } from "@/generated/prisma/enums";
import { db } from "@/lib/db";

const COOKIE = "vh_session";
const LIFETIME_MS = 12 * 60 * 60 * 1000; // one working shift

const hashToken = (token: string) => createHash("sha256").update(token).digest("hex");

export async function createSession(userId: string) {
  const token = randomBytes(32).toString("base64url");
  const expiresAt = new Date(Date.now() + LIFETIME_MS);
  await db.session.deleteMany({ where: { expiresAt: { lt: new Date() } } });
  await db.session.create({ data: { tokenHash: hashToken(token), userId, expiresAt } });
  (await cookies()).set(COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    expires: expiresAt,
  });
}

export async function endSession() {
  const store = await cookies();
  const token = store.get(COOKIE)?.value;
  if (token) await db.session.deleteMany({ where: { tokenHash: hashToken(token) } });
  store.delete(COOKIE);
}

export const getUser = cache(async () => {
  const token = (await cookies()).get(COOKIE)?.value;
  if (!token) return null;
  const session = await db.session.findUnique({
    where: { tokenHash: hashToken(token) },
    select: {
      expiresAt: true,
      user: {
        select: { id: true, username: true, name: true, role: true, active: true, mustChangePassword: true },
      },
    },
  });
  if (!session || session.expiresAt <= new Date() || !session.user.active) return null;
  return session.user;
});

/** Signed in, even if the temporary password has not been changed yet. */
export async function requireSignedIn() {
  return (await getUser()) ?? redirect("/login");
}

/**
 * Call this first in every staff page AND every server action. Hiding a menu
 * link does not protect anything; this check does. Pass roles when only some
 * of the people who can open the module may do this.
 */
export async function requireModule(key: ModuleKey, roles?: Role[]) {
  const user = await requireSignedIn();
  if (user.mustChangePassword) redirect("/account");
  if (!canOpen(user.role, key) || (roles && !roles.includes(user.role))) redirect("/no-access");
  return user;
}
