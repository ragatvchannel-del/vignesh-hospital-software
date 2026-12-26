import type { Metadata } from "next";
import { CenteredPage } from "@/components/centered-page";
import { PageHeader } from "@/components/page-header";
import { ROLE_LABELS } from "@/config/roles";
import { AddStaffForm, EditDetailsForm, EditStaffForms } from "@/features/staff/staff-forms";
import { db } from "@/lib/db";
import { requireModule } from "@/lib/session";
import { SYSTEM_USERNAMES } from "@/features/consultation/rules";

export const metadata: Metadata = { title: "Staff" };

export default async function StaffPage() {
  const admin = await requireModule("staff");
  const staff = await db.user.findMany({
    where: { username: { notIn: SYSTEM_USERNAMES } },
    select: { id: true, name: true, username: true, phone: true, role: true, active: true, speciality: true },
    orderBy: [{ active: "desc" }, { name: "asc" }],
  });

  return (
    <CenteredPage width="wide">
      <PageHeader title="Staff">The role decides which pages a person can open.</PageHeader>
      <section className="mb-10 card p-5">
        <h2 className="mb-4 text-base font-semibold">Add a staff member</h2>
        <AddStaffForm />
      </section>
      <h2 className="mb-3 text-base font-semibold">Staff accounts ({staff.length})</h2>
      <ul className="divide-y divide-line card">
        {staff.map((person) => (
          <li key={person.id} className="px-5 py-4">
            <div className="flex flex-wrap justify-between gap-x-6 gap-y-1">
              <div className="min-w-0">
                <p className="font-medium break-words">{person.name}</p>
                <p className="text-sm break-words text-muted">
                  {[person.username, person.phone, person.role === "DOCTOR" && person.speciality].filter(Boolean).join(", ")}
                </p>
              </div>
              <p className="text-sm">
                {ROLE_LABELS[person.role]}
                {!person.active && <span className="ml-2 text-danger">Deactivated</span>}
              </p>
            </div>
            {person.id === admin.id && <p className="mt-2 text-sm text-muted">This is you.</p>}
            <details className="mt-2">
              <summary className="w-fit py-1 text-sm font-medium text-brand">
                Edit {person.name}&apos;s details
              </summary>
              <EditDetailsForm
                id={person.id} name={person.name} phone={person.phone}
                role={person.role} speciality={person.speciality}
              />
              {person.id !== admin.id && (
                <EditStaffForms id={person.id} role={person.role} active={person.active} />
              )}
            </details>
          </li>
        ))}
      </ul>
    </CenteredPage>
  );
}
