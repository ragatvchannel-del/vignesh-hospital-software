import "server-only";
import { formatMoney } from "@/features/billing/money";
import { getSettings } from "@/features/billing/queries";
import { billNumber } from "@/features/billing/rules";
import { SESSION_LABELS } from "@/features/appointments/status";
import { dbToDay, formatDay } from "@/lib/dates";
import { db } from "@/lib/db";
import { emailReady, sendEmail } from "@/lib/email";
import { bookingRef, PAY_BY_LABELS } from "./rules";
import { googleCalendarUrl, timeLabel, visitDetailsByJoinCode, visitTime } from "./save-link";

const BRAND = "#0f6653";

const escape = (text: string) =>
  text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

const stampOf = (instant: Date) =>
  new Intl.DateTimeFormat("en-IN", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Kolkata" }).format(instant);

type Row = [label: string, value: string];

const rowsHtml = (rows: Row[]) =>
  `<table role="presentation" cellpadding="0" cellspacing="0" style="width:100%;font-size:15px;margin-bottom:20px">
${rows.map(([label, value]) => `<tr><td style="padding:6px 12px 6px 0;color:#6b7280;width:130px;vertical-align:top">${escape(label)}</td><td style="padding:6px 0;font-weight:bold">${escape(value)}</td></tr>`).join("\n")}
</table>`;

const buttonHtml = (href: string, label: string) =>
  `<table role="presentation" cellpadding="0" cellspacing="0"><tr><td style="background:${BRAND};border-radius:8px">
<a href="${escape(href)}" style="display:inline-block;padding:12px 22px;color:#ffffff;font-size:16px;font-weight:bold;text-decoration:none">${escape(label)}</a>
</td></tr></table>`;

const link = (href: string, label: string) => `<a href="${escape(href)}" style="color:${BRAND}">${escape(label)}</a>`;

/** The frame every email shares: hospital name on top, address at the foot. */
function layout(hospital: string, address: string | null, body: string) {
  return `<!DOCTYPE html>
<html><body style="margin:0;padding:0;background:#f4f6f5;font-family:Arial,Helvetica,sans-serif;color:#1f2933">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f4f6f5;padding:24px 12px"><tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#ffffff;border-radius:10px;overflow:hidden">
<tr><td style="background:${BRAND};padding:18px 24px;color:#ffffff;font-size:18px;font-weight:bold">${escape(hospital)}</td></tr>
<tr><td style="padding:24px">
${body}
</td></tr></table>
<p style="font-size:12px;color:#9ca3af;margin:14px 0 0">${escape(hospital)}${address ? ` · ${escape(address)}` : ""}</p>
</td></tr></table>
</body></html>`;
}

const textOf = (rows: Row[]) => rows.map(([label, value]) => `${label}: ${value}`).join("\n");

/* ───────────────────────────── To the patient ───────────────────────────── */

export type PatientEmail = "sent" | "failed" | "no-email" | "skipped" | "not-set-up";

/**
 * Emails a confirmed online booking its video call link, once.
 * Best effort: a failure is logged and the booking stays confirmed.
 */
export async function sendBookingEmail(bookingId: string, origin: string): Promise<PatientEmail> {
  if (!emailReady()) return "not-set-up";
  const booking = await db.onlineBooking.findUnique({
    where: { id: bookingId },
    select: {
      id: true, code: true, name: true, email: true, emailSentAt: true, status: true,
      appointment: { select: { joinCode: true } },
    },
  });
  if (booking && !booking.email) return "no-email";
  const joinCode = booking?.appointment?.joinCode;
  if (!booking?.email || booking.emailSentAt || booking.status !== "CONFIRMED" || !joinCode) return "skipped";

  const settings = await getSettings();
  const saved = await visitDetailsByJoinCode(joinCode, origin, settings.name);
  if (!saved) return "skipped";
  const v = saved.details;
  const ref = bookingRef(booking.code);
  const when = timeLabel(v.time);
  const links = {
    join: v.joinUrl,
    google: googleCalendarUrl(v),
    calendarFile: `${origin}/join/${joinCode}/calendar`,
    booking: `${origin}/customer-booking/${booking.code}`,
    find: `${origin}/customer-booking/find`,
  };
  const rows: Row[] = [
    ["Patient", booking.name],
    ["Doctor", v.doctor],
    ["When", when],
    ["Token", String(v.token)],
    ["Reference", ref],
  ];
  const contact = [settings.phone && `call ${settings.phone}`, settings.email && `write to ${settings.email}`].filter(Boolean).join(" or ");

  const html = layout(settings.name, settings.address, `
<h1 style="margin:0 0 8px;font-size:20px">Your online consultation is confirmed</h1>
<p style="margin:0 0 18px;font-size:15px;line-height:1.5">Hello ${escape(booking.name)}, here are your details. Keep this email: the button below opens your video call.</p>
${rowsHtml(rows)}
${buttonHtml(links.join, "Join video call")}
<p style="margin:10px 0 20px;font-size:13px;color:#6b7280;word-break:break-all">Or open this link: ${link(links.join, links.join)}</p>
<p style="margin:0 0 6px;font-size:15px;font-weight:bold">Add it to your calendar</p>
<p style="margin:0 0 20px;font-size:15px">${link(links.google, "Google Calendar")} &nbsp;·&nbsp; ${link(links.calendarFile, "Other calendar (iPhone)")}</p>
<p style="margin:0 0 6px;font-size:15px;font-weight:bold">On the day</p>
<ul style="margin:0 0 20px;padding-left:20px;font-size:14px;line-height:1.6">
<li>Open the link a few minutes before your time, on a phone or computer with a camera.</li>
<li>Allow the camera and microphone when your browser asks.</li>
<li>Wait in the call; the doctor joins in token order.</li>
</ul>
<p style="margin:0 0 6px;font-size:14px;line-height:1.5">Lost this email? Open ${link(links.find, "Find my booking")} and enter your mobile number and reference <b>${escape(ref)}</b>. You can also see your booking ${link(links.booking, "here")}.</p>
${contact ? `<p style="margin:0 0 6px;font-size:14px;line-height:1.5">Need to change something? Please ${escape(contact)}.</p>` : ""}
<p style="margin:16px 0 0;font-size:13px;color:#b91c1c">Not for emergencies. In an emergency call 108.</p>`);

  const text = [
    `Your online consultation is confirmed - ${v.hospital}`,
    "",
    textOf(rows),
    "",
    `Join the video call at your time: ${links.join}`,
    "",
    `Add to Google Calendar: ${links.google}`,
    `Other calendar (iPhone): ${links.calendarFile}`,
    "",
    `Lost this email? Open ${links.find} and enter your mobile number and reference ${ref}.`,
    contact ? `Need to change something? Please ${contact}.` : "",
    "Not for emergencies. In an emergency call 108.",
  ].join("\n");

  try {
    await sendEmail({
      to: booking.email,
      subject: `Confirmed: online consultation with ${v.doctor}, ${when}`,
      html,
      text,
      replyTo: settings.email,
      idempotencyKey: `booking-confirmed-${booking.id}`,
    });
  } catch (error) {
    console.error(`Booking email for ${booking.id} was not sent:`, error instanceof Error ? error.message : error);
    return "failed";
  }
  await db.onlineBooking.update({ where: { id: booking.id }, data: { emailSentAt: new Date() } });
  return "sent";
}

/* ───────────────────────────── To the hospital ──────────────────────────── */

export type HospitalAlert =
  | { kind: "confirmed"; patientEmail: PatientEmail }
  /** The patient sent a UPI reference (UTR); the desk must check it reached the account. */
  | { kind: "check-utr" }
  /** Paid online, but the visit could not be booked (for example the session filled up). */
  | { kind: "paid-needs-desk" };

const PATIENT_EMAIL_LABELS: Record<PatientEmail, string> = {
  sent: "Yes, the video call link was emailed",
  failed: "Tried, but the email failed; send the link on WhatsApp",
  "no-email": "No email given",
  skipped: "Not sent",
  "not-set-up": "Not sent (email not set up)",
};

/**
 * Tells the hospital's email (Settings) about an online booking: every confirmed
 * booking, and every payment the desk must check. Best effort, like the patient email.
 */
export async function sendHospitalAlert(bookingId: string, origin: string, alert: HospitalAlert) {
  if (!emailReady()) return "not-set-up" as const;
  const settings = await getSettings();
  if (!settings.email) return "no-hospital-email" as const;
  const booking = await db.onlineBooking.findUnique({
    where: { id: bookingId },
    include: {
      doctor: { select: { name: true } },
      appointment: { select: { id: true, token: true } },
      confirmedBy: { select: { name: true } },
    },
  });
  if (!booking) return "skipped" as const;

  const ref = bookingRef(booking.code);
  const day = dbToDay(booking.date);
  const when = timeLabel(await visitTime(booking.doctorId, day, booking.session));
  const fee = booking.feePaise === 0 ? "Free" : formatMoney(booking.feePaise);
  const bill = booking.billId
    ? await db.bill.findUnique({ where: { id: booking.billId }, select: { id: true, financialYear: true, serial: true } })
    : null;

  const patientRows: Row[] = [
    ["Reference", ref],
    ["Patient", `${booking.name} (${booking.gender.toLowerCase()}, ${booking.age} years)`],
    ["Mobile", booking.phone],
    ...(booking.email ? [["Email", booking.email] as Row] : []),
    ["Doctor", booking.doctor.name],
    ["When", `${when} (${SESSION_LABELS[booking.session].toLowerCase()})`],
    ...(booking.appointment ? [["Token", String(booking.appointment.token)] as Row] : []),
    ...(booking.reason ? [["Reason", booking.reason] as Row] : []),
    ["Booked at", stampOf(booking.createdAt)],
  ];
  const paymentRows: Row[] = [
    ["Fee", fee],
    ...(booking.payBy ? [["Paid by", PAY_BY_LABELS[booking.payBy]] as Row] : []),
    ...(booking.upiReference ? [["UPI reference (UTR)", booking.upiReference] as Row] : []),
    ...(booking.payBy === "GATEWAY" && booking.gatewayOrderId ? [["Cashfree order", booking.gatewayOrderId] as Row] : []),
    ...(bill ? [["Bill", billNumber(bill)] as Row] : []),
    ...(booking.confirmedAt ? [["Confirmed", `${stampOf(booking.confirmedAt)}, ${booking.confirmedBy?.name ?? "automatically"}`] as Row] : []),
  ];

  const deskUrl = `${origin}/consultation/bookings?status=CHECKING_PAYMENT`;
  let subject: string, heading: string, intro: string, button: [string, string];
  if (alert.kind === "confirmed") {
    subject = `New online booking: ${booking.name}, ${booking.doctor.name}, ${formatDay(day)} ${SESSION_LABELS[booking.session].toLowerCase()}`;
    heading = "New online booking confirmed";
    intro = "This online consultation is booked and on the doctor's list.";
    paymentRows.push(["Patient emailed", PATIENT_EMAIL_LABELS[alert.patientEmail]]);
    button = booking.appointment ? [`${origin}/appointments/${booking.appointment.id}`, "Open appointment"] : [`${origin}/consultation/bookings`, "Open online bookings"];
  } else if (alert.kind === "check-utr") {
    subject = `Check UPI payment: ${booking.name}, ${fee}, UTR ${booking.upiReference ?? ""}`;
    heading = "Payment to check";
    intro = `${booking.name} says they paid ${fee} by UPI. Check that UTR ${booking.upiReference ?? ""} for the full ${fee} reached the hospital's account, then confirm the booking. Until then the patient cannot join.`;
    button = [deskUrl, "Check and confirm"];
  } else {
    subject = `Paid but not booked: ${booking.name}, ${fee}`;
    heading = "Paid online, but the visit could not be booked";
    intro = `${booking.problem ?? "The payment was received but the visit could not be booked."} Please call the patient to fix a time, or refund them.`;
    button = [deskUrl, "Open bookings to check"];
  }

  const html = layout(settings.name, settings.address, `
<h1 style="margin:0 0 8px;font-size:20px">${escape(heading)}</h1>
<p style="margin:0 0 18px;font-size:15px;line-height:1.5">${escape(intro)}</p>
<p style="margin:0 0 6px;font-size:15px;font-weight:bold">Patient and visit</p>
${rowsHtml(patientRows)}
<p style="margin:0 0 6px;font-size:15px;font-weight:bold">Payment</p>
${rowsHtml(paymentRows)}
${buttonHtml(button[0], button[1])}
<p style="margin:16px 0 0;font-size:12px;color:#6b7280">Sent automatically by the hospital software.${booking.email ? " Reply to this email to write to the patient." : ""}</p>`);

  const text = [heading, "", intro, "", textOf(patientRows), "", textOf(paymentRows), "", `${button[1]}: ${button[0]}`].join("\n");

  try {
    await sendEmail({
      to: settings.email,
      subject,
      html,
      text,
      replyTo: booking.email,
      idempotencyKey: `hospital-${alert.kind}-${booking.id}${alert.kind === "check-utr" ? `-${booking.upiReference}` : ""}`,
    });
  } catch (error) {
    console.error(`Hospital alert (${alert.kind}) for ${booking.id} was not sent:`, error instanceof Error ? error.message : error);
    return "failed" as const;
  }
  return "sent" as const;
}

/** After a booking is confirmed: the patient's email first, then the hospital's alert saying whether it went. */
export async function emailConfirmedBooking(bookingId: string, origin: string) {
  const patientEmail = await sendBookingEmail(bookingId, origin);
  await sendHospitalAlert(bookingId, origin, { kind: "confirmed", patientEmail });
}

/* ─────────────────── Fee of an online visit booked by staff ─────────────────── */

/**
 * Tells the hospital about the fee of a staff-booked online visit: a UPI
 * reference to check, or a payment that came in online. Best effort.
 */
export async function sendVisitFeeAlert(appointmentId: string, origin: string, kind: "check-utr" | "paid-online") {
  if (!emailReady()) return "not-set-up" as const;
  const settings = await getSettings();
  if (!settings.email) return "no-hospital-email" as const;
  const visit = await db.appointment.findUnique({
    where: { id: appointmentId },
    select: {
      id: true, doctorId: true, date: true, session: true, token: true, reason: true,
      feePaise: true, feeUtr: true, feeOrderId: true, joinCode: true,
      doctor: { select: { name: true } },
      patient: { select: { name: true, phone: true } },
      bills: { where: { department: "CONSULTATION" }, orderBy: { createdAt: "desc" }, take: 1, select: { financialYear: true, serial: true } },
    },
  });
  if (!visit) return "skipped" as const;

  const day = dbToDay(visit.date);
  const when = timeLabel(await visitTime(visit.doctorId, day, visit.session));
  const fee = formatMoney(visit.feePaise ?? 0);
  const ref = visit.joinCode ? `VC-${visit.joinCode.slice(0, 6).toUpperCase()}` : "";
  const rows: Row[] = [
    ...(ref ? [["Reference", ref] as Row] : []),
    ["Patient", visit.patient.name],
    ["Mobile", visit.patient.phone],
    ["Doctor", visit.doctor.name],
    ["When", `${when} (${SESSION_LABELS[visit.session].toLowerCase()})`],
    ["Token", String(visit.token)],
    ...(visit.reason ? [["Reason", visit.reason] as Row] : []),
    ["Fee", fee],
    ...(kind === "check-utr" && visit.feeUtr ? [["UPI reference (UTR)", visit.feeUtr] as Row] : []),
    ...(kind === "paid-online" && visit.feeOrderId ? [["Cashfree order", visit.feeOrderId] as Row] : []),
    ...(kind === "paid-online" && visit.bills[0] ? [["Bill", billNumber(visit.bills[0])] as Row] : []),
  ];
  const visitUrl = `${origin}/appointments/${visit.id}`;
  const [subject, heading, intro, button] = kind === "check-utr"
    ? [
      `Check UPI payment: ${visit.patient.name}, ${fee}, UTR ${visit.feeUtr ?? ""}`,
      "Video call fee to check",
      `${visit.patient.name} says they paid the ${fee} video consultation fee by UPI. Check that UTR ${visit.feeUtr ?? ""} for the full ${fee} reached the hospital's account, then confirm it on the appointment. Until then the patient cannot join the call.`,
      "Check and confirm",
    ]
    : [
      `Fee paid online: ${visit.patient.name}, ${fee}, ${formatDay(day)}`,
      "Video call fee paid online",
      `${visit.patient.name} paid the ${fee} video consultation fee through Cashfree. The bill is made and the patient can now join.`,
      "Open appointment",
    ];

  const html = layout(settings.name, settings.address, `
<h1 style="margin:0 0 8px;font-size:20px">${escape(heading)}</h1>
<p style="margin:0 0 18px;font-size:15px;line-height:1.5">${escape(intro)}</p>
${rowsHtml(rows)}
${buttonHtml(visitUrl, button)}
<p style="margin:16px 0 0;font-size:12px;color:#6b7280">Sent automatically by the hospital software.</p>`);
  const text = [heading, "", intro, "", textOf(rows), "", `${button}: ${visitUrl}`].join("\n");

  try {
    await sendEmail({
      to: settings.email,
      subject,
      html,
      text,
      idempotencyKey: `visit-fee-${kind}-${visit.id}${kind === "check-utr" ? `-${visit.feeUtr}` : ""}`,
    });
  } catch (error) {
    console.error(`Visit fee alert (${kind}) for ${visit.id} was not sent:`, error instanceof Error ? error.message : error);
    return "failed" as const;
  }
  return "sent" as const;
}
