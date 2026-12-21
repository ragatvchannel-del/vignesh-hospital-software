import { STATUS_LABELS } from "@/features/appointments/status";
import type { AppointmentStatus } from "@/generated/prisma/enums";

const STYLES: Record<AppointmentStatus, string> = {
  BOOKED: "bg-neutral-soft text-ink",
  WAITING: "bg-wait-soft text-wait",
  IN_CONSULTATION: "bg-info-soft text-info",
  DONE: "bg-brand-soft text-brand-dark",
  NO_SHOW: "bg-neutral-soft text-muted",
  CANCELLED: "bg-danger-soft text-danger",
};

export function StatusBadge({ status }: { status: AppointmentStatus }) {
  return (
    <span className={`inline-block rounded px-2 py-0.5 text-xs font-medium whitespace-nowrap ${STYLES[status]}`}>
      {STATUS_LABELS[status]}
    </span>
  );
}
