import type { Metadata } from "next";
import Link from "next/link";
import { CenteredPage } from "@/components/centered-page";
import { PageHeader } from "@/components/page-header";
import { EnquiryForm } from "@/features/crm/forms";
import { crmStaff, referrerChoices } from "@/features/crm/queries";
import { addDays, today } from "@/lib/dates";
import { db } from "@/lib/db";
import { requireModule } from "@/lib/session";

export const metadata: Metadata = { title: "New enquiry" };

export default async function NewEnquiryPage() {
  const user = await requireModule("crm");
  const [doctors, staff, referrers] = await Promise.all([
    db.user.findMany({ where: { role: "DOCTOR", active: true }, select: { id: true, name: true }, orderBy: { name: "asc" } }),
    crmStaff(),
    referrerChoices(),
  ]);
  return (
    <CenteredPage>
      <PageHeader title="New enquiry">
        <Link href="/crm/enquiries" className="link">Enquiries</Link> · Someone who called, walked in or messaged
      </PageHeader>
      <div className="card p-5 sm:p-6">
        <EnquiryForm referrers={referrers} doctors={doctors} staff={staff.filter((person) => person.id !== user.id)} followUpDefault={addDays(today(), 1)} minDate={today()} />
      </div>
    </CenteredPage>
  );
}
