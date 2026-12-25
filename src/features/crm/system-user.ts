import "server-only";
import type { Prisma } from "@/generated/prisma/client";
import { CRM_USERNAME } from "./rules";

/** The never-active account that website enquiries and automatic messages are recorded under. */
export async function crmSystemUserId(tx: Prisma.TransactionClient) {
  const user = await tx.user.upsert({
    where: { username: CRM_USERNAME },
    create: { username: CRM_USERNAME, name: "Automatic", role: "RECEPTION", passwordHash: "!", mustChangePassword: false, active: false },
    update: {},
    select: { id: true },
  });
  return user.id;
}
