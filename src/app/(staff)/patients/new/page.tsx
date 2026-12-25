import type { Metadata } from "next";
import { CenteredPage } from "@/components/centered-page";
import { PageHeader } from "@/components/page-header";
import { referrerChoices } from "@/features/crm/queries";
import { enquiryNumber } from "@/features/crm/rules";
import { PatientForm } from "@/features/patients/patient-form";
import { today } from "@/lib/dates";
import { db } from "@/lib/db";
import { requireModule } from "@/lib/session";

export const metadata: Metadata = { title: "Register patient" };

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

export default async function NewPatientPage({ searchParams }: Props) {
  await requireModule("patients", ["ADMIN", "RECEPTION"]);
  const wanted = (await searchParams).enquiry;
  // Registering someone from the CRM starts with what they already told us.
  const enquiry = typeof wanted === "string"
    ? await db.enquiry.findFirst({ where: { id: wanted, patientId: null }, select: { id: true, number: true, name: true, phone: true, referrerId: true } })
    : null;
  const referrers = await referrerChoices();
  return (
    <CenteredPage>
      <PageHeader title="Register patient">
        The VH number is given automatically.{enquiry && ` From enquiry ${enquiryNumber(enquiry.number)}, which will be marked converted.`}
      </PageHeader>
      <PatientForm referrers={referrers} maxDate={today()} enquiryId={enquiry?.id} initial={enquiry ? { name: enquiry.name, phone: enquiry.phone, referrerId: enquiry.referrerId ?? "" } : undefined} />
    </CenteredPage>
  );
}
