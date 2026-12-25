import type { Metadata } from "next";
import { PageHeader } from "@/components/page-header";
import { ReferrerForm } from "@/features/crm/outreach-forms";
import { CrmNav } from "@/features/crm/parts";
import { dueCount } from "@/features/crm/queries";
import { REFERRER_LABELS } from "@/features/crm/rules";
import { formatPhone } from "@/features/patients/format";
import { startOfDay, today } from "@/lib/dates";
import { db } from "@/lib/db";
import { requireModule } from "@/lib/session";

export const metadata: Metadata = { title: "Referrals" };

export default async function ReferralsPage() {
  const user = await requireModule("crm");
  const month = { createdAt: { gte: startOfDay(`${today().slice(0, 7)}-01`) } };
  const [referrers, patientsNow, due] = await Promise.all([
    db.referrer.findMany({ include: { _count: { select: { patients: true, enquiries: true } } }, orderBy: [{ active: "desc" }, { name: "asc" }] }),
    db.patient.groupBy({ by: ["referrerId"], where: { referrerId: { not: null }, ...month }, _count: true }),
    dueCount(),
  ]);
  const rows = referrers
    .map((row) => ({ ...row, now: patientsNow.find((found) => found.referrerId === row.id)?._count ?? 0 }))
    .sort((a, b) => Number(b.active) - Number(a.active) || b._count.patients - a._count.patients);

  return (
    <>
      <PageHeader title="Referrals">Doctors, clinics and people who send patients to you</PageHeader>
      <CrmNav role={user.role} current="/crm/referrals" due={due} />
      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_24rem]">
        <section>
          <h2 className="mb-3 text-base font-semibold">Who refers patients ({rows.length})</h2>
          {rows.length === 0 ? <p className="card p-8 text-center text-muted">Nobody yet. Add the first one, then choose them when you add a patient or an enquiry.</p> : (
            <ul className="card divide-y divide-line">
              {rows.map((row) => (
                <li key={row.id} className={`px-4 py-3.5 sm:px-5 ${row.active ? "" : "text-muted"}`}>
                  <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-1">
                    <div className="min-w-0">
                      <p className="font-medium break-words">{row.name}{!row.active && " (switched off)"}</p>
                      <p className="text-sm text-muted">{[REFERRER_LABELS[row.kind], row.phone && formatPhone(row.phone), row.note].filter(Boolean).join(" · ")}</p>
                    </div>
                    <p className="text-sm tabular-nums"><span className="font-medium">{row._count.patients} {row._count.patients === 1 ? "patient" : "patients"}</span><span className="text-muted">, {row.now} this month · {row._count.enquiries} {row._count.enquiries === 1 ? "enquiry" : "enquiries"}</span></p>
                  </div>
                  <details className="mt-1.5">
                    <summary className="w-fit text-sm text-muted hover:text-ink">Edit</summary>
                    <div className="mt-3 max-w-xl text-ink"><ReferrerForm referrer={row} /></div>
                  </details>
                </li>
              ))}
            </ul>
          )}
        </section>
        <section className="card p-5">
          <h2 className="mb-4 font-medium">Add someone</h2>
          <ReferrerForm />
        </section>
      </div>
    </>
  );
}
