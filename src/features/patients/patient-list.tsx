import Link from "next/link";
import type { findPatients } from "./queries";
import { formatAge, formatPhone, GENDER_LABELS, patientNumber } from "./format";

type Patients = Awaited<ReturnType<typeof findPatients>>["patients"];

export function PatientList({ patients, hrefFor }: { patients: Patients; hrefFor: (id: string) => string }) {
  return (
    <ul className="card divide-y divide-line">
      {patients.map((patient) => (
        <li key={patient.id}>
          <Link
            href={hrefFor(patient.id)}
            className="grid gap-x-4 gap-y-0.5 px-5 py-3.5 hover:bg-canvas sm:grid-cols-[6.5rem_minmax(0,1fr)_9rem_8rem] sm:items-center"
          >
            <span className="text-sm text-muted tabular-nums">{patientNumber(patient.number)}</span>
            <span className="font-medium break-words">{patient.name}</span>
            <span className="text-sm text-muted">{GENDER_LABELS[patient.gender]}, {formatAge(patient.dateOfBirth)}</span>
            <span className="text-sm tabular-nums sm:text-right">{formatPhone(patient.phone)}</span>
          </Link>
        </li>
      ))}
    </ul>
  );
}
