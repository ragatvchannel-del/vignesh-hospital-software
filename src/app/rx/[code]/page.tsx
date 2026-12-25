import { ThemeToggle } from "@/components/theme-toggle";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Mark } from "@/components/mark";
import { getSettings } from "@/features/billing/queries";
import { PrintButton } from "@/features/consultation/print-button";
import { prescriptionByCode } from "@/features/consultation/queries";
import { formatAge, GENDER_LABELS, patientNumber } from "@/features/patients/format";
import { addDays, dbToDay, formatDay } from "@/lib/dates";
import { PublicFooter } from "@/features/legal/parts";

export const metadata: Metadata = { title: "Prescription" };

export default async function PrescriptionPage({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  const [rx, settings] = await Promise.all([prescriptionByCode(code), getSettings()]);
  if (!rx) notFound();

  const visitDay = dbToDay(rx.appointment.date);
  const { patient, doctor } = rx.appointment;
  const reviewDate = rx.reviewInDays ? addDays(visitDay, rx.reviewInDays) : null;

  return (
    <div className="min-h-dvh bg-canvas px-4 pt-3 pb-8 print:bg-white print:p-0">
      <ThemeToggle className="mb-2 ml-auto" />
      <main className="mx-auto max-w-3xl space-y-5">
        <div className="flex justify-end print:hidden">
          <PrintButton label="Print prescription" />
        </div>

        <article className="card space-y-6 p-6 sm:p-8 print:rounded-none print:border-0 print:p-0">
          <header className="flex flex-wrap items-start justify-between gap-4 border-b border-line pb-5">
            <div className="flex items-start gap-3">
              <Mark />
              <div>
                <h1 className="text-xl font-semibold">{settings.name}</h1>
                {settings.address && <p className="text-sm text-muted">{settings.address}</p>}
                {settings.phone && <p className="text-sm text-muted">Phone: {settings.phone}</p>}
              </div>
            </div>
            <div className="text-left text-sm sm:text-right">
              <p className="font-semibold">{doctor.name}</p>
              {doctor.speciality && <p className="text-muted">{doctor.speciality}</p>}
              <p className="mt-1 text-muted">Date: {formatDay(visitDay)}</p>
            </div>
          </header>

          <dl className="grid gap-3 rounded-lg bg-canvas px-4 py-3 text-sm sm:grid-cols-3 print:bg-transparent print:px-0">
            <div>
              <dt className="text-muted">Patient</dt>
              <dd className="font-medium">{patient.name}</dd>
            </div>
            <div>
              <dt className="text-muted">UHID / Token</dt>
              <dd className="font-medium">{patientNumber(patient.number)} · Token {rx.appointment.token}</dd>
            </div>
            <div>
              <dt className="text-muted">Age / Gender</dt>
              <dd className="font-medium">{formatAge(patient.dateOfBirth)}, {GENDER_LABELS[patient.gender]}</dd>
            </div>
          </dl>

          {rx.appointment.diagnosis && (
            <div>
              <h2 className="text-sm font-medium text-muted">Diagnosis</h2>
              <p className="mt-1">{rx.appointment.diagnosis}</p>
            </div>
          )}

          <div>
            <h2 className="mb-3 text-lg font-semibold">Rx</h2>
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left text-sm">
                <thead>
                  <tr className="border-b border-line text-muted">
                    <th className="py-2 pr-3 font-medium">Medicine</th>
                    <th className="py-2 pr-3 font-medium">Dose</th>
                    <th className="py-2 pr-3 font-medium">Timing</th>
                    <th className="py-2 font-medium">Days</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {rx.items.map((item, idx) => (
                    <tr key={idx}>
                      <td className="py-3 pr-3 align-top">
                        <p className="font-medium">{item.medicine}</p>
                        {item.note && <p className="text-xs text-muted">{item.note}</p>}
                      </td>
                      <td className="py-3 pr-3 align-top whitespace-nowrap">{item.dose || "—"}</td>
                      <td className="py-3 pr-3 align-top whitespace-nowrap">{item.timing || "—"}</td>
                      <td className="py-3 align-top whitespace-nowrap">{item.days || "—"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {rx.advice && (
            <div className="border-t border-line pt-4">
              <h2 className="text-sm font-medium text-muted">Advice</h2>
              <p className="mt-1 whitespace-pre-wrap">{rx.advice}</p>
            </div>
          )}

          {reviewDate && (
            <p className="rounded-lg bg-brand-soft px-4 py-3 text-sm text-brand-dark">
              <strong>Review visit:</strong> Please come back after {rx.reviewInDays} {rx.reviewInDays === 1 ? "day" : "days"} ({formatDay(reviewDate)}).
            </p>
          )}
        </article>
        <PublicFooter className="pt-2" />
      </main>
    </div>
  );
}
