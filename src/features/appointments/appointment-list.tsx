import { Video } from "lucide-react";
import Link from "next/link";
import { StatusBadge } from "@/components/status-badge";
import { FEE_LABELS, FEE_STYLES, feeBlocksJoin } from "@/features/consultation/rules";
import { formatAge, formatPhone, GENDER_LABELS } from "@/features/patients/format";
import type { AppointmentRow } from "./queries";
import { MoveButtons } from "./status-actions";
import { nextSteps } from "./status";

type Props = { rows: AppointmentRow[]; day: string; today: string };

export function AppointmentList({ rows, day, today }: Props) {
  return (
    <ul className="divide-y divide-line">
      {rows.map(({ id, token, status, mode, reason, patient, feeStatus }) => {
        const closed = status === "CANCELLED" || status === "NO_SHOW";
        // The list offers only the usual next step; the rest is on the appointment page.
        const steps = closed || status === "DONE" ? [] : nextSteps(status, day, today).slice(0, 1);
        return (
          <li
            key={id}
            className="grid grid-cols-[2.5rem_minmax(0,1fr)_auto] items-center gap-x-4 gap-y-2 px-5 py-3.5 md:grid-cols-[2.5rem_minmax(0,1fr)_7rem_8rem]"
          >
            <span className={`text-2xl font-semibold tabular-nums ${closed ? "text-muted" : "text-brand"}`}>
              <span className="sr-only">Token </span>{token}
            </span>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <Link href={`/appointments/${id}`} className={`font-medium break-words underline-offset-4 hover:underline ${closed ? "text-muted" : ""}`}>
                  {patient.name}
                </Link>
                {mode === "ONLINE" && (
                  <span className="inline-flex items-center gap-1 rounded-full bg-info-soft px-2 py-0.5 text-xs font-medium text-info">
                    <Video size={12} aria-hidden />Video
                  </span>
                )}
                {!closed && feeBlocksJoin(feeStatus) && feeStatus && (
                  <span className={`inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium ${FEE_STYLES[feeStatus]}`}>{FEE_LABELS[feeStatus]}</span>
                )}
              </div>
              <p className="text-sm break-words text-muted">
                {GENDER_LABELS[patient.gender]}, {formatAge(patient.dateOfBirth)}, {formatPhone(patient.phone)}
              </p>
              {reason && <p className="text-sm break-words">{reason}</p>}
            </div>
            <div><StatusBadge status={status} /></div>
            {steps.length > 0 && (
              <div className="col-start-2 col-end-4 md:col-auto md:justify-self-end">
                <MoveButtons id={id} status={status} steps={steps} patientName={patient.name} compact />
              </div>
            )}
          </li>
        );
      })}
    </ul>
  );
}
