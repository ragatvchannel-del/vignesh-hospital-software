import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { PageHeader } from "@/components/page-header";
import { patientNumber, yearsOld } from "@/features/patients/format";
import { PatientForm } from "@/features/patients/patient-form";
import { dbToDay, today } from "@/lib/dates";
import { db } from "@/lib/db";
import { requireModule } from "@/lib/session";

export const metadata: Metadata = { title: "Edit patient" };

export default async function EditPatientPage({ params }: { params: Promise<{ id: string }> }) {
  await requireModule("patients", ["ADMIN", "RECEPTION"]);
  const patient = await db.patient.findUnique({ where: { id: (await params).id } });
  if (!patient) notFound();
  const initial = {
    name: patient.name,
    gender: patient.gender,
    dateOfBirth: patient.dobEstimated ? "" : dbToDay(patient.dateOfBirth),
    age: patient.dobEstimated ? String(yearsOld(patient.dateOfBirth)) : "",
    phone: patient.phone,
    altPhone: patient.altPhone ?? "",
    address: patient.address ?? "",
    bloodGroup: patient.bloodGroup ?? "",
    allergies: patient.allergies ?? "",
    notes: patient.notes ?? "",
  };
  return (
    <>
      <PageHeader title={`Edit ${patient.name}`}>{patientNumber(patient.number)}</PageHeader>
      <PatientForm id={patient.id} initial={initial} maxDate={today()} />
    </>
  );
}
