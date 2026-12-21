import "server-only";
import type { Prisma } from "@/generated/prisma/client";

/** Pass the transaction client so the log is saved together with the change. */
export function writeAudit(
  tx: Prisma.TransactionClient,
  entry: {
    userId: string;
    action: string;
    entity: string;
    entityId?: string;
    details?: Prisma.InputJsonValue;
  },
) {
  return tx.auditLog.create({ data: entry });
}
