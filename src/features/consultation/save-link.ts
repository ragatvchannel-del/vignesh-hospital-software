import "server-only";
import type { DaySession } from "@/generated/prisma/enums";
import { dayToDb, dbToDay, formatDay, formatMinutes } from "@/lib/dates";
import { db } from "@/lib/db";

/** Used when nothing else says when the session is. */
const DEFAULT_HOURS: Record<DaySession, [number, number]> = { MORNING: [9 * 60, 13 * 60], EVENING: [17 * 60, 20 * 60] };

export type VisitTime = { day: string; startMinute: number; endMinute: number };

/** When the doctor sees online patients in that session. */
export async function visitTime(doctorId: string, day: string, session: DaySession): Promise<VisitTime> {
  const select = { startMinute: true, endMinute: true };
  // Visits booked before online times existed used the weekly hours.
  const hours = await db.onlineHours.findUnique({ where: { doctorId_date_session: { doctorId, date: dayToDb(day), session } }, select })
    ?? await db.doctorHours.findUnique({ where: { doctorId_session: { doctorId, session } }, select });
  const [startMinute, endMinute] = hours ? [hours.startMinute, hours.endMinute] : DEFAULT_HOURS[session];
  return { day, startMinute, endMinute };
}

/** The same for many visits, with two lookups in all. */
export async function visitTimes(visits: { id: string; doctorId: string; day: string; session: DaySession }[]) {
  const doctorId = { in: [...new Set(visits.map((v) => v.doctorId))] };
  const [opened, weekly] = await Promise.all([
    db.onlineHours.findMany({ where: { doctorId, date: { in: [...new Set(visits.map((v) => v.day))].map(dayToDb) } } }),
    db.doctorHours.findMany({ where: { doctorId } }),
  ]);
  return new Map(visits.map((v): [string, VisitTime] => {
    const mine = (h: { doctorId: string; session: DaySession }) => h.doctorId === v.doctorId && h.session === v.session;
    const hours = opened.find((h) => mine(h) && dbToDay(h.date) === v.day) ?? weekly.find(mine);
    const [startMinute, endMinute] = hours ? [hours.startMinute, hours.endMinute] : DEFAULT_HOURS[v.session];
    return [v.id, { day: v.day, startMinute, endMinute }];
  }));
}

export const timeLabel = (time: VisitTime) =>
  `${formatDay(time.day)}, ${formatMinutes(time.startMinute)} to ${formatMinutes(time.endMinute)}`;

/** "20261223T090000", a local time in India for calendars. */
function stamp(day: string, minutes: number) {
  const hh = String(Math.floor(minutes / 60)).padStart(2, "0");
  const mm = String(minutes % 60).padStart(2, "0");
  return `${day.replaceAll("-", "")}T${hh}${mm}00`;
}

export type VisitDetails = { hospital: string; doctor: string; token: number; joinUrl: string; time: VisitTime };

const titleOf = (v: VisitDetails) => `Online consultation with ${v.doctor}, ${v.hospital}`;
const notesOf = (v: VisitDetails) =>
  `Token ${v.token}. Open this link at your time to join the video call:\n${v.joinUrl}`;

/** Opens Google Calendar with the visit filled in. */
export function googleCalendarUrl(v: VisitDetails) {
  const params = new URLSearchParams({
    action: "TEMPLATE",
    text: titleOf(v),
    dates: `${stamp(v.time.day, v.time.startMinute)}/${stamp(v.time.day, v.time.endMinute)}`,
    ctz: "Asia/Kolkata",
    details: notesOf(v),
    location: v.joinUrl,
  });
  return `https://calendar.google.com/calendar/render?${params}`;
}

/** The same visit as a calendar file, for iPhone and other calendar apps. */
export function calendarFile(v: VisitDetails, uid: string) {
  const escape = (text: string) => text.replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\n/g, "\\n");
  const now = new Date().toISOString().replace(/[-:]/g, "").slice(0, 15) + "Z";
  return [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Vignesh Hospital//Online consultation//EN",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    "BEGIN:VTIMEZONE",
    "TZID:Asia/Kolkata",
    "BEGIN:STANDARD",
    "DTSTART:19700101T000000",
    "TZOFFSETFROM:+0530",
    "TZOFFSETTO:+0530",
    "TZNAME:IST",
    "END:STANDARD",
    "END:VTIMEZONE",
    "BEGIN:VEVENT",
    `UID:${uid}@vignesh-hospital`,
    `DTSTAMP:${now}`,
    `DTSTART;TZID=Asia/Kolkata:${stamp(v.time.day, v.time.startMinute)}`,
    `DTEND;TZID=Asia/Kolkata:${stamp(v.time.day, v.time.endMinute)}`,
    `SUMMARY:${escape(titleOf(v))}`,
    `DESCRIPTION:${escape(notesOf(v))}`,
    `URL:${v.joinUrl}`,
    `LOCATION:${escape(v.joinUrl)}`,
    "BEGIN:VALARM",
    "TRIGGER:-PT15M",
    "ACTION:DISPLAY",
    `DESCRIPTION:${escape(titleOf(v))}`,
    "END:VALARM",
    "END:VEVENT",
    "END:VCALENDAR",
    "",
  ].join("\r\n");
}

/** A message the patient sends to themselves or family on WhatsApp. */
export function whatsappText(v: VisitDetails, reference: string) {
  return `${titleOf(v)}\n${timeLabel(v.time)}\nToken: ${v.token}\nReference: ${reference}\n\nJoin the video call here at your time:\n${v.joinUrl}`;
}

/** The short reference shown with a video call link, used with the mobile number to find it again. */
export const visitRef = (joinCode: string) => `VC-${joinCode.slice(0, 6).toUpperCase()}`;

/** Everything needed to save the link of an online visit, by its join code. */
export async function visitDetailsByJoinCode(joinCode: string, origin: string, hospital: string) {
  const visit = await db.appointment.findFirst({
    where: { joinCode, mode: "ONLINE" },
    select: { id: true, date: true, session: true, token: true, status: true, doctorId: true, doctor: { select: { name: true } } },
  });
  if (!visit || visit.status === "CANCELLED") return null;
  const day = visit.date.toISOString().slice(0, 10);
  const details: VisitDetails = {
    hospital, doctor: visit.doctor.name, token: visit.token,
    joinUrl: `${origin}/join/${joinCode}`, time: await visitTime(visit.doctorId, day, visit.session),
  };
  return { id: visit.id, details };
}
