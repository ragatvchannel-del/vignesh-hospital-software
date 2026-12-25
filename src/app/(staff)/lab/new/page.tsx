import type { Metadata } from "next";
import Link from "next/link";
import { PageHeader } from "@/components/page-header";
import { OrderForm } from "@/features/lab/forms";
import { orderableTests } from "@/features/lab/queries";
import { ORDER_ROLES, TEST_ROLES } from "@/features/lab/rules";
import { formatAge, GENDER_LABELS, patientNumber } from "@/features/patients/format";
import { PatientList } from "@/features/patients/patient-list";
import { findPatients } from "@/features/patients/queries";
import { db } from "@/lib/db";
import { requireModule } from "@/lib/session";

export const metadata: Metadata = { title: "New lab order" };

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

export default async function NewLabOrderPage({ searchParams }: Props) {
  const user = await requireModule("lab", ORDER_ROLES);
  const params = await searchParams;
  const value = (key: string) => (typeof params[key] === "string" ? params[key] : "");

  const visit = value("appointment")
    ? await db.appointment.findFirst({
        where: { id: value("appointment"), status: { not: "CANCELLED" }, ...(user.role === "DOCTOR" && { doctorId: user.id }) },
        select: { id: true, patientId: true, token: true, doctorId: true, doctor: { select: { name: true } } },
      })
    : null;
  const patientId = visit?.patientId ?? value("patient");
  const patient = patientId
    ? await db.patient.findUnique({ where: { id: patientId }, select: { id: true, name: true, number: true, gender: true, dateOfBirth: true, allergies: true } })
    : null;
  if (!patient) return <ChoosePatient query={value("find").trim().slice(0, 100)} />;

  const [tests, doctors] = await Promise.all([
    orderableTests(),
    db.user.findMany({ where: { role: "DOCTOR", active: true }, select: { id: true, name: true }, orderBy: { name: "asc" } }),
  ]);

  return (
    <>
      <PageHeader title="New lab order">
        For {patient.name}, {patientNumber(patient.number)}, {GENDER_LABELS[patient.gender]}, {formatAge(patient.dateOfBirth)}
        {visit && `, seeing ${visit.doctor.name}, token ${visit.token}`}.{" "}
        {!visit && <Link href="/lab/new" className="link">Choose someone else</Link>}
      </PageHeader>
      {patient.allergies && (
        <p className="mb-5 rounded-lg bg-danger-soft px-4 py-3 text-danger"><strong>Disease:</strong> {patient.allergies}</p>
      )}
      {tests.length === 0 ? (
        <p className="card p-8 text-center text-muted">
          No lab tests are set up yet.{" "}
          {TEST_ROLES.includes(user.role) ? <Link href="/lab/tests" className="link">Add lab tests</Link> : "Ask the admin or the lab to add them."}
        </p>
      ) : (
        <OrderForm
          patientId={patient.id}
          appointmentId={visit?.id ?? null}
          tests={tests.map((test) => ({ id: test.id, name: test.service.name, pricePaise: test.service.pricePaise, sample: test.sample }))}
          doctors={doctors}
          defaultDoctorId={visit?.doctorId ?? null}
          isDoctor={user.role === "DOCTOR"}
        />
      )}
    </>
  );
}

async function ChoosePatient({ query }: { query: string }) {
  const { patients, total } = await findPatients(query);
  return (
    <>
      <PageHeader title="Who are the tests for?">Find the patient. New patients are registered at the front desk first.</PageHeader>
      <form className="mb-5 flex max-w-xl items-end gap-2">
        <label className="label min-w-0 flex-1">
          Name, phone or VH number
          <input name="find" type="search" className="field" defaultValue={query} autoFocus />
        </label>
        <button type="submit" className="button">Search</button>
      </form>
      {patients.length > 0 ? (
        <>
          <p className="mb-2 text-sm text-muted">
            {query ? `${total} found${total > patients.length ? `, showing the first ${patients.length}` : ""}` : "Latest patients"}
          </p>
          <PatientList patients={patients} hrefFor={(id) => `/lab/new?patient=${id}`} />
        </>
      ) : (
        <p className="card p-8 text-center text-muted">{query ? "No patient matches." : "No patients are registered yet."}</p>
      )}
    </>
  );
}
