"use server";

import { redirect } from "next/navigation";
import { tenDigits } from "@/features/crm/rules";
import { addDays, dayToDb, today } from "@/lib/dates";
import { db } from "@/lib/db";
import { bookingRef } from "./rules";
import { visitRef } from "./save-link";

export type FindState = { error?: string; values?: Record<string, string> } | undefined;

const NOT_FOUND = "No booking matches this mobile number and reference. Check both, or call the hospital.";

/**
 * A patient who lost their link finds it again with the mobile number they
 * booked with and the short reference shown on their page. Both must match,
 * so a mobile number alone never reveals anyone's booking.
 */
export async function findBooking(_: FindState, form: FormData): Promise<FindState> {
  const values = { phone: String(form.get("phone") ?? ""), reference: String(form.get("reference") ?? "") };
  const phone = tenDigits(values.phone);
  if (!phone) return { error: "Enter the 10-digit mobile number you booked with.", values };
  const reference = values.reference.trim().toUpperCase().replace(/\s+/g, "");
  const match = /^(OB|VC)-?([A-Z0-9_-]{6})$/.exec(reference);
  if (!match) return { error: "Enter the reference shown on your booking, such as OB-JWYH9Y or VC-AB12CD.", values };
  const wanted = `${match[1]}-${match[2]}`;
  const since = dayToDb(addDays(today(), -60));

  if (match[1] === "OB") {
    const bookings = await db.onlineBooking.findMany({ where: { phone, date: { gte: since } }, select: { code: true }, take: 100 });
    const found = bookings.find((b) => bookingRef(b.code) === wanted);
    if (found) redirect(`/customer-booking/${found.code}`);
  } else {
    const visits = await db.appointment.findMany({
      where: { mode: "ONLINE", joinCode: { not: null }, date: { gte: since }, patient: { phone } },
      select: { joinCode: true },
      take: 100,
    });
    const found = visits.find((v) => v.joinCode && visitRef(v.joinCode) === wanted);
    if (found?.joinCode) redirect(`/join/${found.joinCode}`);
  }
  return { error: NOT_FOUND, values };
}
