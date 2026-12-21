import { formatClock, formatDay, toDay } from "@/lib/dates";

/** "19 Dec 2026, 4:05 pm" in hospital time. */
export const dbDayLabel = (instant: Date) => `${formatDay(toDay(instant))}, ${formatClock(instant)}`;
