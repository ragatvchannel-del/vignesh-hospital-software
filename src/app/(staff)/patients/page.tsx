import { UserPlus } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { PageHeader } from "@/components/page-header";
import { PatientList } from "@/features/patients/patient-list";
import { findPatients, PATIENTS_PER_PAGE } from "@/features/patients/queries";
import { requireModule } from "@/lib/session";

export const metadata: Metadata = { title: "Patients" };

type Props = { searchParams: Promise<{ q?: string | string[]; page?: string | string[] }> };

export default async function PatientsPage({ searchParams }: Props) {
  const user = await requireModule("patients");
  const params = await searchParams;
  const query = typeof params.q === "string" ? params.q.trim().slice(0, 100) : "";
  const page = Math.min(Math.max(1, Math.floor(Number(params.page)) || 1), 100_000);
  const { patients, total } = await findPatients(query, page);
  const lastPage = Math.max(1, Math.ceil(total / PATIENTS_PER_PAGE));
  const pageHref = (n: number) => `/patients?${new URLSearchParams({ ...(query && { q: query }), page: String(n) })}`;
  const canRegister = user.role !== "DOCTOR";

  return (
    <>
      <PageHeader
        title={query ? `Patients matching "${query}"` : "Patients"}
        actions={canRegister && <Link href="/patients/new" className="button"><UserPlus size={18} aria-hidden />Register patient</Link>}
      >
        {total} {total === 1 ? "patient" : "patients"}
        {query && <>. <Link href="/patients" className="link">Show all</Link></>}
      </PageHeader>
      {patients.length > 0 ? (
        <PatientList patients={patients} hrefFor={(id) => `/patients/${id}`} />
      ) : (
        <p className="card p-8 text-center text-muted">
          {query ? "No patient matches. Check the spelling, or search by phone number." : "No patients are registered yet."}
        </p>
      )}
      {lastPage > 1 && (
        <nav aria-label="Pages" className="mt-4 flex items-center justify-between text-sm">
          {page > 1 ? <Link href={pageHref(page - 1)} className="button-quiet">Previous</Link> : <span />}
          <span className="text-muted">Page {page} of {lastPage}</span>
          {page < lastPage ? <Link href={pageHref(page + 1)} className="button-quiet">Next</Link> : <span />}
        </nav>
      )}
    </>
  );
}
