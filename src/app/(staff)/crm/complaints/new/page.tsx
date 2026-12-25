import type { Metadata } from "next";
import Link from "next/link";
import { CenteredPage } from "@/components/centered-page";
import { PageHeader } from "@/components/page-header";
import { ComplaintForm } from "@/features/crm/outreach-forms";
import { crmStaff } from "@/features/crm/queries";
import { db } from "@/lib/db";
import { requireModule } from "@/lib/session";

export const metadata: Metadata = { title: "New complaint" };

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

export default async function NewComplaintPage({ searchParams }: Props) {
  const user = await requireModule("crm");
  const { patient: patientId } = await searchParams;
  const [patient, staff] = await Promise.all([
    typeof patientId === "string" ? db.patient.findUnique({ where: { id: patientId }, select: { id: true, name: true, phone: true } }) : null,
    crmStaff(),
  ]);
  return (
    <CenteredPage>
      <PageHeader title="New complaint">
        <Link href="/crm/complaints" className="link">Complaints</Link> · {patient ? `From ${patient.name}` : "From a patient, a relative or a visitor"}
      </PageHeader>
      <div className="card p-5 sm:p-6"><ComplaintForm patient={patient ?? undefined} staff={staff.filter((person) => person.id !== user.id)} /></div>
    </CenteredPage>
  );
}
