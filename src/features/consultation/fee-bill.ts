import "server-only";
import { randomUUID } from "node:crypto";
import type { Prisma } from "@/generated/prisma/client";
import type { PaymentMethod } from "@/generated/prisma/enums";
import { calculateBill } from "@/features/billing/money";
import { financialYearOf } from "@/features/billing/rules";
import { today } from "@/lib/dates";
import { SYSTEM_USERNAME } from "./rules";

/**
 * The staff account that automatic confirmations are recorded under, so bills
 * and the audit log say "Online booking" rather than naming a real person.
 * It is never active, so nobody can sign in with it.
 */
export async function systemUserId(tx: Prisma.TransactionClient) {
  const user = await tx.user.upsert({
    where: { username: SYSTEM_USERNAME },
    create: {
      username: SYSTEM_USERNAME, name: "Online booking", role: "RECEPTION",
      passwordHash: "!", mustChangePassword: false, active: false,
    },
    update: {},
    select: { id: true },
  });
  return user.id;
}

type FeeBill = {
  patientId: string;
  appointmentId: string;
  customerName: string;
  customerPhone: string;
  feePaise: number;
  method: PaymentMethod;
  reference: string | null;
  userId: string;
};

/** A paid "Online consultation" bill, numbered like every other bill. */
export async function createFeeBill(tx: Prisma.TransactionClient, input: FeeBill) {
  const settings = await tx.hospitalSettings.findUnique({ where: { id: 1 } });
  const gstEnabled = Boolean(settings?.gstEnabled);
  const calc = calculateBill([{ quantity: 1, unitPricePaise: input.feePaise, gstRateBp: 0 }], 0, gstEnabled);
  const financialYear = financialYearOf(today());
  const { last: serial } = await tx.billCounter.upsert({
    where: { financialYear },
    create: { financialYear, last: 1 },
    update: { last: { increment: 1 } },
  });
  return tx.bill.create({
    data: {
      financialYear,
      serial,
      requestKey: randomUUID(),
      department: "CONSULTATION",
      patientId: input.patientId,
      appointmentId: input.appointmentId,
      customerName: input.customerName,
      customerPhone: input.customerPhone,
      taxed: gstEnabled,
      gstin: gstEnabled ? settings?.gstin ?? null : null,
      subtotalPaise: calc.subtotalPaise,
      discountPaise: 0,
      taxPaise: calc.taxPaise,
      totalPaise: calc.totalPaise,
      paidPaise: calc.totalPaise,
      madeById: input.userId,
      items: {
        create: calc.items.map((item, position) => ({
          position,
          name: "Online consultation",
          quantity: item.quantity,
          unitPricePaise: item.unitPricePaise,
          gstRateBp: item.gstRateBp,
          discountPaise: item.discountPaise,
          taxPaise: item.taxPaise,
          totalPaise: item.totalPaise,
        })),
      },
      payments: {
        create: {
          kind: "PAYMENT",
          method: input.method,
          amountPaise: calc.totalPaise,
          reference: input.reference,
          takenById: input.userId,
        },
      },
    },
    select: { id: true, financialYear: true, serial: true },
  });
}
