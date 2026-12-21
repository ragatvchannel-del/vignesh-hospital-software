import type { Metadata } from "next";
import Link from "next/link";
import { PageHeader } from "@/components/page-header";
import { listDoctors } from "@/features/appointments/queries";
import { SESSION_LABELS, WEEKDAYS } from "@/features/appointments/status";
import { formatMinutes } from "@/lib/dates";
import { requireModule } from "@/lib/session";

export const metadata: Metadata = { title: "Doctor hours" };

export default async function HoursPage() {
  await requireModule("appointments", ["ADMIN"]);
  const doctors = await listDoctors();
  return (
    <>
      <PageHeader title="Doctor hours">Patients can be booked only within these sessions.</PageHeader>
      {doctors.length === 0 ? (
        <p className="card p-8 text-center text-muted">
          No doctors yet. <Link href="/staff" className="link">Add a staff member</Link> with the Doctor role first.
        </p>
      ) : (
        <ul className="card divide-y divide-line">
          {doctors.map((doctor) => (
            <li key={doctor.id}>
              <Link href={`/appointments/hours/${doctor.id}`} className="flex flex-wrap items-center justify-between gap-x-8 gap-y-2 px-5 py-4 hover:bg-canvas">
                <span>
                  <span className="block font-medium">{doctor.name}</span>
                  <span className="block text-sm text-muted">{doctor.speciality ?? "Speciality not set"}</span>
                </span>
                <span className="text-sm sm:text-right">
                  {doctor.hours.length === 0 && <span className="text-danger">No hours set, cannot be booked</span>}
                  {doctor.hours.map((h) => (
                    <span key={h.session} className="block">
                      {SESSION_LABELS[h.session]}: {h.weekdays.length === 7 ? "every day" : h.weekdays.map((d) => WEEKDAYS[d]).join(", ")},{" "}
                      {formatMinutes(h.startMinute)} to {formatMinutes(h.endMinute)}
                    </span>
                  ))}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
