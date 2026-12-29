import { ThemeToggle } from "@/components/theme-toggle";
import { CalendarDays, CheckCircle2, FileText, Video } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Mark } from "@/components/mark";
import { SESSION_LABELS } from "@/features/appointments/status";
import { formatMoney } from "@/features/billing/money";
import { getSettings } from "@/features/billing/queries";
import { FreeConfirmButton, GatewayPayButton, UpiReferenceForm } from "@/features/consultation/booking-controls";
import { gatewayReady } from "@/features/consultation/cashfree";
import { settleGatewayPayment } from "@/features/consultation/gateway";
import { bookingByCode } from "@/features/consultation/queries";
import { bookingRef, STATUS_LABELS, STATUS_STYLES, upiPayment } from "@/features/consultation/rules";
import { UpiPayBox } from "@/features/consultation/upi-pay-box";
import { dbToDay, formatDay } from "@/lib/dates";
import { PublicFooter } from "@/features/legal/parts";
import { visitDetailsByJoinCode } from "@/features/consultation/save-link";
import { SaveLinkCard } from "@/features/consultation/save-link-parts";
import { onlineSessionClosed } from "@/features/appointments/queries";
import { siteUrl } from "@/lib/site";
import { emailReady } from "@/lib/email";

export const metadata: Metadata = { title: "Your online booking" };

type Props = {
  params: Promise<{ code: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

export default async function PublicBookingStatusPage({ params, searchParams }: Props) {
  const { code } = await params;
  const query = await searchParams;
  const [initialBooking, settings] = await Promise.all([bookingByCode(code), getSettings()]);
  if (!initialBooking) notFound();

  let booking = initialBooking;
  // Coming back from Cashfree, or opening the page again later: ask Cashfree whether it was paid.
  if (booking.gatewayOrderId && (booking.status === "AWAITING_PAYMENT" || booking.status === "CHECKING_PAYMENT") && !booking.problem) {
    const settled = await settleGatewayPayment(booking.id);
    if (settled !== "UNKNOWN") booking = (await bookingByCode(code)) ?? booking;
  }
  const backFromGateway = query.paid === "1" && booking.status === "AWAITING_PAYMENT";
  const joinCode = booking.status === "CONFIRMED" ? booking.appointment?.joinCode ?? null : null;
  const saved = joinCode ? await visitDetailsByJoinCode(joinCode, await siteUrl(), settings.name) : null;

  const ref = bookingRef(booking.code);
  const day = dbToDay(booking.date);
  const feeLabel = booking.feePaise === 0 ? "Free" : formatMoney(booking.feePaise);

  const over = booking.status === "AWAITING_PAYMENT" && await onlineSessionClosed(booking.doctor.id, day, booking.session);

  const upi = booking.status === "AWAITING_PAYMENT" && booking.feePaise > 0 ? upiPayment(settings, booking.feePaise, ref) : null;

  return (
    <div className="min-h-dvh bg-canvas px-4 pt-3 pb-8 sm:pb-12">
      <ThemeToggle className="mb-2 ml-auto" />
      <main className="mx-auto max-w-lg space-y-6">
        <div className="flex items-center gap-3">
          <Mark />
          <div>
            <p className="text-lg font-semibold">{settings.name}</p>
            <p className="text-sm text-muted">Booking reference {ref}</p>
          </div>
        </div>

        <section className="card space-y-5 p-6">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <h1 className="text-xl font-semibold break-words">{booking.name}</h1>
              <p className="text-sm text-muted">{booking.doctor.name}{booking.doctor.speciality ? `, ${booking.doctor.speciality}` : ""}</p>
            </div>
            <span className={`badge shrink-0 ${STATUS_STYLES[booking.status]}`}>
              {STATUS_LABELS[booking.status]}
            </span>
          </div>

          <dl className="space-y-2.5 border-y border-line py-4 text-sm">
            <div className="flex items-center justify-between gap-4">
              <dt className="flex items-center gap-1.5 text-muted"><CalendarDays size={14} aria-hidden />Session</dt>
              <dd className="font-medium">{formatDay(day)}, {SESSION_LABELS[booking.session].toLowerCase()}</dd>
            </div>
            <div className="flex items-center justify-between gap-4">
              <dt className="text-muted">Fee</dt>
              <dd className="font-medium">{feeLabel}</dd>
            </div>
            {booking.appointment && (
              <div className="flex items-center justify-between gap-4">
                <dt className="text-muted">Token</dt>
                <dd className="font-semibold text-brand">{booking.appointment.token}</dd>
              </div>
            )}
          </dl>

          {booking.problem && (
            <p className="rounded-lg bg-danger-soft px-4 py-3 text-sm text-danger">
              {booking.problem}
            </p>
          )}

          {booking.status === "CONFIRMED" && booking.appointment?.joinCode && (
            <div className="space-y-3">
              <p className="flex items-center gap-2 rounded-lg bg-brand-soft px-4 py-3 text-sm font-medium text-brand-dark">
                <CheckCircle2 size={18} aria-hidden />
                Your online consultation is confirmed.
              </p>
              <Link href={`/join/${booking.appointment.joinCode}`} className="button w-full">
                <Video size={16} aria-hidden />Open video call page
              </Link>
              {booking.email && (booking.emailSentAt || emailReady()) && (
                <p className="text-sm text-muted">
                  {booking.emailSentAt ? "We have emailed" : "We are emailing"} these details to <strong className="text-ink">{booking.email}</strong>.
                  If it is not in your inbox, look in Spam or Promotions.
                </p>
              )}
              {saved && <SaveLinkCard visit={saved.details} calendarHref={`/join/${joinCode}/calendar`} reference={ref} />}
              {booking.appointment.prescription && (
                <Link href={`/rx/${booking.appointment.prescription.code}`} className="button-quiet w-full">
                  <FileText size={16} aria-hidden />View prescription
                </Link>
              )}
            </div>
          )}

          {booking.status === "CHECKING_PAYMENT" && booking.payBy === "UPI" && (
            <div className="rounded-lg bg-wait-soft px-4 py-3 text-sm text-wait">
              We have received your UPI reference (<strong>{booking.upiReference}</strong>). The hospital desk will verify it and confirm your booking shortly. Bookmark or refresh this page to get your video call link.
            </div>
          )}

          {over && (
            <div className="space-y-4">
              <p className="rounded-lg bg-wait-soft px-4 py-3 text-sm text-wait">
                This time is over or no longer open, so please do not pay for this booking. Choose a new time instead.
              </p>
              <Link href={`/customer-booking?doctor=${booking.doctor.id}`} className="button w-full">Choose a new time</Link>
              {booking.feePaise > 0 && (
                <details>
                  <summary className="w-fit cursor-pointer text-sm text-muted">Already paid for this booking?</summary>
                  <div className="space-y-3 pt-3">
                    <p className="text-sm text-muted">
                      If you paid online, refresh this page in a few minutes. If you paid by UPI, send the reference number and the hospital will call you.
                    </p>
                    <UpiReferenceForm code={booking.code} />
                  </div>
                </details>
              )}
            </div>
          )}

          {!over && booking.status === "AWAITING_PAYMENT" && booking.feePaise === 0 && (
            <FreeConfirmButton code={booking.code} />
          )}

          {!over && booking.status === "AWAITING_PAYMENT" && booking.feePaise > 0 && (
            <div className="space-y-5">
              {backFromGateway && (
                <p className="rounded-lg bg-wait-soft px-4 py-3 text-sm text-wait">
                  The payment is not complete yet. If money was taken from your account, wait a minute and refresh this page; it confirms by itself once the payment reaches us. Otherwise, try again.
                </p>
              )}
              {gatewayReady() && <GatewayPayButton code={booking.code} amountLabel={feeLabel} />}

              {upi && (
                <UpiPayBox payment={upi} amountLabel={feeLabel}>
                  <UpiReferenceForm code={booking.code} />
                </UpiPayBox>
              )}

              <p className="text-center text-xs text-muted">
                Payments follow our <Link href="/refund-policy" className="link">Refund &amp; Cancellation Policy</Link>.
              </p>

              {!gatewayReady() && !upi && (
                <p className="rounded-lg bg-wait-soft px-4 py-3 text-sm text-wait">
                  Online payment is not set up yet.
                  {settings.phone && ` Please call ${settings.phone} to confirm booking ${ref}.`}
                </p>
              )}
            </div>
          )}

          {booking.status === "CANCELLED" && (
            <p className="text-sm text-muted">
              This booking is cancelled. <Link href="/customer-booking" className="link">Book again</Link>
            </p>
          )}
        </section>

        {settings.phone && (
          <p className="text-center text-sm text-muted">
            Questions? Call <a href={`tel:${settings.phone}`} className="link">{settings.phone}</a> and share <strong>{ref}</strong>.
          </p>
        )}
        <PublicFooter className="pt-2" />
      </main>
    </div>
  );
}
