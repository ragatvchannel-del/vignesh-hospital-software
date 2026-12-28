/**
 * Calendar days travel through the app as "YYYY-MM-DD" text in hospital time
 * (IST), so a server running in another time zone never shifts a date.
 */
const TIME_ZONE = "Asia/Kolkata";

const isoDay = new Intl.DateTimeFormat("en-CA", { timeZone: TIME_ZONE, year: "numeric", month: "2-digit", day: "2-digit" });

export const toDay = (instant: Date) => isoDay.format(instant);
export const today = () => toDay(new Date());

/** A day as stored in a date column, and back. */
export const dayToDb = (day: string) => new Date(`${day}T00:00:00Z`);
export const dbToDay = (date: Date) => date.toISOString().slice(0, 10);

export function isDay(value: unknown): value is string {
  if (typeof value !== "string" || !/^(19|20)\d{2}-\d{2}-\d{2}$/.test(value)) return false;
  const date = dayToDb(value);
  return !Number.isNaN(date.getTime()) && dbToDay(date) === value;
}

export function addDays(day: string, count: number) {
  const date = dayToDb(day);
  date.setUTCDate(date.getUTCDate() + count);
  return dbToDay(date);
}

export const weekdayOf = (day: string) => dayToDb(day).getUTCDay();

/** Midnight in India at the start of the day, for comparing with timestamps. */
export const startOfDay = (day: string) => new Date(`${day}T00:00:00+05:30`);

export function formatDay(day: string, options: Intl.DateTimeFormatOptions = { day: "numeric", month: "short", year: "numeric" }) {
  return new Intl.DateTimeFormat("en-IN", { ...options, timeZone: "UTC" }).format(dayToDb(day));
}

export function formatClock(instant: Date) {
  return new Intl.DateTimeFormat("en-IN", { hour: "numeric", minute: "2-digit", hour12: true, timeZone: TIME_ZONE }).format(instant);
}

export function formatMinutes(minutes: number) {
  const hour = Math.floor(minutes / 60);
  return `${hour % 12 || 12}:${String(minutes % 60).padStart(2, "0")} ${hour < 12 ? "am" : "pm"}`;
}

/** Between minutes after midnight and the "HH:MM" used by time inputs. */
export const minutesToInput = (minutes: number) =>
  `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;
export const inputToMinutes = (value: string) => Number(value.slice(0, 2)) * 60 + Number(value.slice(3, 5));

export const hourNow = () =>
  Number(new Intl.DateTimeFormat("en-GB", { hour: "2-digit", hourCycle: "h23", timeZone: TIME_ZONE }).format(new Date()));

/** Minutes after midnight in hospital time, such as 545 at 9:05 am. */
export function minutesOf(instant: Date) {
  const [hour, minute] = new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit", hourCycle: "h23", timeZone: TIME_ZONE })
    .format(instant)
    .split(":")
    .map(Number);
  return hour * 60 + minute;
}

/** Whether a time of day, in minutes after midnight, has passed on that day in hospital time. */
export function hasPassed(day: string, minute: number, now = new Date()) {
  const current = toDay(now);
  return day < current || (day === current && minutesOf(now) >= minute);
}

/** The moment a "HH:MM" clock time happens on a day in India. */
export const atClock = (day: string, time: string) => new Date(`${day}T${time}:00+05:30`);

/** How long ago something happened today, such as "25 min". */
export function formatWait(since: Date) {
  const minutes = Math.max(0, Math.floor((Date.now() - since.getTime()) / 60_000));
  if (minutes < 60) return `${minutes} min`;
  return `${Math.floor(minutes / 60)} h${minutes % 60 ? ` ${minutes % 60} min` : ""}`;
}
