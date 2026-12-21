import type { Metadata } from "next";
import Link from "next/link";
import { PageHeader } from "@/components/page-header";
import { EnquiryForm } from "@/features/crm/forms";
import { crmStaff } from "@/features/crm/queries";
import { addDays, today } from "@/lib/dates";
import { db } from "@/lib/db";
import { requireModule } from "@/lib/session";

export const metadata: Metadata = { title: "New enquiry" };

export default async function NewEnquiryPage() {
  const user = await requireModule("crm");
  const [doctors, staff] = await Promise.all([
    db.user.findMany({ where: { role: "DOCTOR", active: true }, select: { id: true, name: true }, orderBy: { name: "asc" } }),
    crmStaff(),
  ]);
  return (
    <>
      <PageHeader title="New enquiry">
        <Link href="/crm/enquiries" className="link">Enquiries</Link> · Someone who called, walked in or messaged
      </PageHeader>
      <div className="card max-w-3xl p-5 sm:p-6">
        <EnquiryForm doctors={doctors} staff={staff.filter((person) => person.id !== user.id)} followUpDefault={addDays(today(), 1)} minDate={today()} />
      </div>
    </>
  );
}
