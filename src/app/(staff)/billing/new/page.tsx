import { randomUUID } from "node:crypto";
import type { Metadata } from "next";
import Link from "next/link";
import { PageHeader } from "@/components/page-header";
import { BillForm } from "@/features/billing/bill-form";
import { getSettings } from "@/features/billing/queries";
import { departmentsFor, isManager } from "@/features/billing/rules";
import { patientNumber } from "@/features/patients/format";
import { PatientList } from "@/features/patients/patient-list";
import { findPatients } from "@/features/patients/queries";
import { dayToDb, today } from "@/lib/dates";
import { db } from "@/lib/db";
import { requireModule } from "@/lib/session";

export const metadata: Metadata = { title: "New bill" };

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

export default async function NewBillPage({ searchParams }: Props) {
  const user = await requireModule("billing");
  const params = await searchParams;
  const value = (key: string) => (typeof params[key] === "string" ? params[key] : "");

  const visit = value("appointment")
    ? await db.appointment.findUnique({
        where: { id: value("appointment") },
        select: { id: true, patientId: true, token: true, doctor: { select: { name: true } } },
      })
    : null;
  const patientId = visit?.patientId ?? value("patient");
  const patient = patientId
    ? await db.patient.findUnique({ where: { id: patientId }, select: { id: true, name: true, number: true } })
    : null;
  if (!patient && value("customer") !== "new") return <ChoosePatient query={value("find").trim().slice(0, 100)} />;

  const departments = departmentsFor(user.role);
  const [priced, settings] = await Promise.all([
    db.service.findMany({
      where: { active: true, department: { in: departments } },
      select: {
        id: true, department: true, name: true, pricePaise: true, gstRateBp: true,
        stockItem: {
          select: {
            unit: true,
            batches: { where: { quantity: { gt: 0 }, expiry: { gte: dayToDb(today()) } }, select: { quantity: true } },
          },
        },
      },
      orderBy: { name: "asc" },
    }),
    getSettings(),
  ]);
  // Items kept in stock carry how many units can be sold now.
  const services = priced.map(({ stockItem, ...service }) => ({
    ...service,
    stock: stockItem && { unit: stockItem.unit, available: stockItem.batches.reduce((sum, batch) => sum + batch.quantity, 0) },
  }));

  return (
    <>
      <PageHeader title="New bill">
        {patient ? `For ${patient.name}, ${patientNumber(patient.number)}` : "For a customer who is not registered"}
        {visit && `, seeing ${visit.doctor.name}, token ${visit.token}`}.{" "}
        <Link href="/billing/new" className="link">Choose someone else</Link>
      </PageHeader>
      <BillForm
        requestKey={randomUUID()}
        patientId={patient?.id ?? null}
        appointmentId={visit?.id ?? null}
        departments={departments}
        services={services}
        gstEnabled={settings.gstEnabled}
        canManage={isManager(user.role)}
      />
    </>
  );
}

async function ChoosePatient({ query }: { query: string }) {
  const { patients, total } = await findPatients(query);
  return (
    <>
      <PageHeader
        title="Who is the bill for?"
        actions={<Link href="/billing/new?customer=new" className="button-quiet">Bill someone not registered</Link>}
      />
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
          <PatientList patients={patients} hrefFor={(id) => `/billing/new?patient=${id}`} />
        </>
      ) : (
        <p className="card p-8 text-center text-muted">{query ? "No patient matches." : "No patients are registered yet."}</p>
      )}
    </>
  );
}
