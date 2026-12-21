import type { AppointmentStatus, DaySession } from "@/generated/prisma/enums";

export const SESSION_LABELS: Record<DaySession, string> = { MORNING: "Morning", EVENING: "Evening" };
export const SESSIONS = Object.keys(SESSION_LABELS) as DaySession[];
export const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

export const STATUS_LABELS: Record<AppointmentStatus, string> = {
  BOOKED: "Booked",
  WAITING: "Waiting",
  IN_CONSULTATION: "With doctor",
  DONE: "Seen",
  NO_SHOW: "Did not come",
  CANCELLED: "Cancelled",
};
export const STATUSES = Object.keys(STATUS_LABELS) as AppointmentStatus[];

export type Step = { to: AppointmentStatus; label: string };

/** The allowed next steps; the first is the usual one. Cancelling is separate because it needs a reason. */
const NEXT: Record<AppointmentStatus, Step[]> = {
  BOOKED: [{ to: "WAITING", label: "Mark arrived" }, { to: "NO_SHOW", label: "Did not come" }],
  WAITING: [{ to: "IN_CONSULTATION", label: "Call in" }, { to: "NO_SHOW", label: "Left without being seen" }],
  IN_CONSULTATION: [{ to: "DONE", label: "Finish visit" }, { to: "WAITING", label: "Back to waiting" }],
  DONE: [{ to: "IN_CONSULTATION", label: "Reopen visit" }],
  NO_SHOW: [{ to: "WAITING", label: "Arrived late" }],
  CANCELLED: [],
};

export function nextSteps(status: AppointmentStatus, day: string, today: string): Step[] {
  if (day > today) return [];
  if (day === today) return NEXT[status];
  // After the day is over, only tidy up what was left open.
  return NEXT[status].filter((step) => step.to === "NO_SHOW" || step.to === "DONE");
}

export const canCancel = (status: AppointmentStatus) => status === "BOOKED" || status === "WAITING";
