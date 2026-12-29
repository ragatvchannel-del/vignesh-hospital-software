import "server-only";
import { createHash, randomBytes } from "node:crypto";
import { cookies } from "next/headers";
import type { AppointmentStatus, DaySession } from "@/generated/prisma/enums";
import { dbToDay, formatDay, formatMinutes, startOfDay } from "@/lib/dates";
import { db } from "@/lib/db";
import { JOIN_EARLY_MINUTES, JOIN_LATE_MINUTES } from "./rules";
import { visitTime } from "./save-link";

type Visit = { id: string; doctorId: string; date: Date; session: DaySession; status: AppointmentStatus };

/** Whether the patient may enter the call now: only around the doctor's time, and not after the visit. */
export async function joinWindow(visit: Visit) {
  if (visit.status === "DONE" || visit.status === "NO_SHOW") {
    return { state: "OVER", message: "This consultation is over, so its link no longer opens the call." } as const;
  }
  const time = await visitTime(visit.doctorId, dbToDay(visit.date), visit.session);
  const at = (minute: number) => startOfDay(time.day).getTime() + minute * 60_000;
  const opensAt = at(time.startMinute - JOIN_EARLY_MINUTES);
  const now = Date.now();
  // The doctor has called this patient in, so the clock does not matter.
  if (visit.status === "IN_CONSULTATION") return { state: "OPEN" } as const;
  if (now < opensAt) {
    const opens = formatMinutes(Math.max(0, time.startMinute - JOIN_EARLY_MINUTES));
    return { state: "EARLY", opensAt, message: `The Join button opens at ${opens} on ${formatDay(time.day)}. Come back to this page then.` } as const;
  }
  if (now > at(time.endMinute + JOIN_LATE_MINUTES)) {
    return { state: "OVER", message: "The time for this consultation is over. Please call the hospital for a new time." } as const;
  }
  return { state: "OPEN" } as const;
}

export const LINK_IN_USE =
  "This link has already been used on another phone or browser. Open it on the one you joined with. If you have changed phones, call the hospital and ask them to reset your link.";

const cookieName = (visitId: string) => `vh_call_${visitId}`;
const hash = (value: string) => createHash("sha256").update(value).digest("hex");

/** Whether the link was first used on some other phone or browser. */
export async function usedElsewhere(visit: { id: string; joinDevice: string | null }) {
  if (!visit.joinDevice) return false;
  const mine = (await cookies()).get(cookieName(visit.id))?.value;
  return !mine || hash(mine) !== visit.joinDevice;
}

/**
 * Ties the patient's link to the first phone or browser that joins with it.
 * The same one can join again, so a dropped call is not lost. False when the
 * link belongs to another one. Only for server actions: it sets a cookie.
 */
export async function claimLink(visit: { id: string; joinDevice: string | null }) {
  if (visit.joinDevice) return !(await usedElsewhere(visit));
  const secret = randomBytes(24).toString("base64url");
  // Two phones pressing Join together: only one gets it.
  const { count } = await db.appointment.updateMany({ where: { id: visit.id, joinDevice: null }, data: { joinDevice: hash(secret) } });
  if (count === 0) return false;
  (await cookies()).set(cookieName(visit.id), secret, {
    httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/", maxAge: 3 * 24 * 60 * 60,
  });
  return true;
}
