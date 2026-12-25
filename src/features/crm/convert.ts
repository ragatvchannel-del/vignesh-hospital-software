import "server-only";
import type { Prisma } from "@/generated/prisma/client";
import { patientNumber } from "@/features/patients/format";
import { writeAudit } from "@/lib/audit";
import { STATUS_LABELS } from "./rules";

/**
 * Links an enquiry to its patient record and marks it converted. Used by
 * "link patient" in the CRM and by registering a patient from an enquiry.
 */
export async function convertEnquiry(
  tx: Prisma.TransactionClient,
  enquiryId: string,
  patient: { id: string; name: string; number: number },
  userId: string,
) {
  const enquiry = await tx.enquiry.findUnique({ where: { id: enquiryId } });
  if (!enquiry || enquiry.status === "CONVERTED") return;
  await tx.enquiry.update({ where: { id: enquiry.id }, data: { status: "CONVERTED", patientId: patient.id, lostReason: null } });
  // Whoever referred the enquiry also referred the patient.
  if (enquiry.referrerId) await tx.patient.updateMany({ where: { id: patient.id, referrerId: null }, data: { referrerId: enquiry.referrerId } });
  // Open follow-ups now also show on the patient's record.
  await tx.followUp.updateMany({ where: { enquiryId: enquiry.id, status: "OPEN" }, data: { patientId: patient.id } });
  await tx.crmActivity.create({
    data: {
      kind: "STATUS",
      text: `${STATUS_LABELS[enquiry.status]} → Converted: registered as ${patient.name}, ${patientNumber(patient.number)}`,
      enquiryId: enquiry.id, patientId: patient.id, userId,
    },
  });
  await writeAudit(tx, { userId, action: "enquiry.convert", entity: "Enquiry", entityId: enquiry.id, details: { patientId: patient.id } });
}
