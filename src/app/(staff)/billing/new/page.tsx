import { randomUUID } from "node:crypto";
import type { Metadata } from "next";
import Link from "next/link";
import { PageHeader } from "@/components/page-header";
import { BillForm } from "@/features/billing/bill-form";
import { getSettings } from "@/features/billing/queries";
import { departmentsFor, isManager } from "@/features/billing/rules";
import { labNumber } from "@/features/lab/rules";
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

  // A lab order still waiting for a live bill.
  const labOrder = value("labOrder")
    ? await db.labOrder.findFirst({
        where: { id: value("labOrder"), status: { not: "CANCELLED" }, OR: [{ billId: null }, { bill: { cancelledAt: { not: null } } }] },
        select: {
          id: true, number: true, patientId: true, appointmentId: true,
          items: { orderBy: { position: "asc" }, select: { test: { select: { service: { select: { id: true, name: true, pricePaise: true, gstRateBp: true, active: true } } } } } },
        },
      })
    : null;
  const visitId = labOrder?.appointmentId ?? value("appointment");
  const visit = visitId
    ? await db.appointment.findUnique({
        where: { id: visitId },
        select: { id: true, patientId: true, token: true, doctor: { select: { name: true } } },
      })
    : null;
  const patientId = labOrder?.patientId ?? visit?.patientId ?? value("patient");
  const patient = patientId
    ? await db.patient.findUnique({ where: { id: patientId }, select: { id: true, name: true, number: true } })
    : null;
  if (!patient && value("customer") !== "new") return <ChoosePatient query={value("find").trim().slice(0, 100)} />;

  const departments = labOrder && departmentsFor(user.role).includes("LAB") ? (["LAB"] as const).slice() : departmentsFor(user.role);
  // Tests taken off the price list since ordering are left for the biller to add by hand.
  const initialLines = labOrder && departments.includes("LAB")
    ? labOrder.items.map(({ test }) => test.service).filter((service) => service.active)
      .map(({ id, name, pricePaise, gstRateBp }) => ({ serviceId: id, name, unitPricePaise: pricePaise, gstRateBp }))
    : [];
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
        {visit && `, seeing ${visit.doctor.name}, token ${visit.token}`}
        {labOrder && `, lab order ${labNumber(labOrder.number)}`}.{" "}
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
        labOrderId={labOrder && departments.includes("LAB") ? labOrder.id : null}
        initialLines={initialLines}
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
