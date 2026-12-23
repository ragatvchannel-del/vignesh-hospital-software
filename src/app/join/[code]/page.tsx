import { CalendarDays, FileText, Video } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import QRCode from "qrcode";
import { Mark } from "@/components/mark";
import { StatusBadge } from "@/components/status-badge";
import { SESSION_LABELS } from "@/features/appointments/status";
import { formatMoney } from "@/features/billing/money";
import { getSettings } from "@/features/billing/queries";
import { GatewayPayButton, UpiReferenceForm } from "@/features/consultation/booking-controls";
import { gatewayReady } from "@/features/consultation/cashfree";
import { feeBlocksJoin, upiLink } from "@/features/consultation/rules";
import { settleVisitFee } from "@/features/consultation/visit-fee";
import { videoReady } from "@/features/consultation/daily";
import { visitByJoinCode } from "@/features/consultation/queries";
import { PatientJoinButton } from "@/features/consultation/video-button";
import { dbToDay, formatDay } from "@/lib/dates";
import { PublicFooter } from "@/features/legal/parts";
import { visitDetailsByJoinCode, visitRef } from "@/features/consultation/save-link";
import { SaveLinkCard } from "@/features/consultation/save-link-parts";
import { siteUrl } from "@/lib/site";

export const metadata: Metadata = { title: "Video consultation" };

type Props = {
  params: Promise<{ code: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

export default async function JoinCallPage({ params, searchParams }: Props) {
  const { code } = await params;
  const query = await searchParams;
  const [found, settings, origin] = await Promise.all([visitByJoinCode(code), getSettings(), siteUrl()]);
  if (!found) notFound();
  let visit = found;
  // Back from Cashfree, or opening the page again later: ask Cashfree whether the fee was paid.
  if (visit.feeStatus === "UNPAID" && visit.feeOrderId && !visit.feeProblem) {
    const settled = await settleVisitFee(visit.id, origin);
    if (settled !== "UNKNOWN") visit = (await visitByJoinCode(code)) ?? visit;
  }

  const day = dbToDay(visit.date);
  const cancelled = visit.status === "CANCELLED";
  const ready = videoReady();
  // Until the visit is over, help the patient keep this link for their time.
  const over = visit.status === "DONE" || visit.status === "NO_SHOW";
  const saved = cancelled || over ? null : await visitDetailsByJoinCode(code, origin, settings.name);
  // Online visits booked by staff: the fee comes first, then the join button.
  const locked = !cancelled && !over && feeBlocksJoin(visit.feeStatus);
  const feeLabel = formatMoney(visit.feePaise ?? 0);
  const backFromGateway = query.paid === "1" && visit.feeStatus === "UNPAID";
  let qrDataUrl: string | null = null;
  let payHref: string | null = null;
  if (locked && visit.feeStatus === "UNPAID" && settings.upiId) {
    payHref = upiLink({ upiId: settings.upiId, upiName: settings.upiName || settings.name, paise: visit.feePaise ?? 0, note: visitRef(code) });
    qrDataUrl = await QRCode.toDataURL(payHref, { width: 220, margin: 1 });
  }

  return (
    <div className="min-h-dvh bg-canvas px-4 py-10">
      <main className="mx-auto max-w-lg space-y-6">
        <div className="flex items-center gap-3">
          <Mark />
          <div>
            <p className="text-lg font-semibold">{settings.name}</p>
            <p className="text-sm text-muted">Online video consultation</p>
          </div>
        </div>

        <section className="card space-y-5 p-6">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h1 className="text-xl font-semibold">Hello, {visit.patient.name}</h1>
              <p className="mt-1 text-sm text-muted">Token {visit.token} · Reference {visitRef(code)}</p>
            </div>
            <StatusBadge status={visit.status} />
          </div>

          <dl className="space-y-3 border-y border-line py-4 text-sm">
            <div className="flex items-center justify-between gap-4">
              <dt className="text-muted">Doctor</dt>
              <dd className="text-right font-medium">
                {visit.doctor.name}
                {visit.doctor.speciality && <span className="block text-xs font-normal text-muted">{visit.doctor.speciality}</span>}
              </dd>
            </div>
            <div className="flex items-center justify-between gap-4">
              <dt className="flex items-center gap-1.5 text-muted"><CalendarDays size={14} aria-hidden />Date</dt>
              <dd className="font-medium">{formatDay(day)}, {SESSION_LABELS[visit.session].toLowerCase()}</dd>
            </div>
            {visit.feeStatus && visit.feePaise !== null && (
              <div className="flex items-center justify-between gap-4">
                <dt className="text-muted">Consultation fee</dt>
                <dd className="font-medium">
                  {feeLabel}{" "}
                  <span className={visit.feeStatus === "PAID" || visit.feeStatus === "WAIVED" ? "text-brand" : "text-danger"}>
                    {visit.feeStatus === "PAID" ? "(paid)" : visit.feeStatus === "WAIVED" ? "(no fee)" : visit.feeStatus === "CHECKING" ? "(being checked)" : "(not paid)"}
                  </span>
                </dd>
              </div>
            )}
            {visit.reason && (
              <div className="flex items-center justify-between gap-4">
                <dt className="text-muted">Reason</dt>
                <dd className="text-right">{visit.reason}</dd>
              </div>
            )}
          </dl>

          {cancelled ? (
            <p className="rounded-md bg-danger-soft px-4 py-3 text-sm text-danger">
              This appointment has been cancelled.
              {settings.phone && ` Call ${settings.phone} if you need help.`}
            </p>
          ) : locked ? (
            <div className="space-y-5">
              {visit.feeProblem && (
                <p className="rounded-md bg-danger-soft px-4 py-3 text-sm text-danger">{visit.feeProblem}</p>
              )}
              {visit.feeStatus === "CHECKING" ? (
                <p className="rounded-md bg-wait-soft px-4 py-3 text-sm text-wait">
                  We have received your UPI reference (<strong>{visit.feeUtr}</strong>). The hospital desk will check it.
                  Refresh this page after a few minutes: the Join button appears once your payment is confirmed.
                </p>
              ) : (
                <>
                  <div>
                    <h2 className="text-lg font-semibold">Pay {feeLabel} to join your consultation</h2>
                    <p className="text-sm text-muted">The video call opens here once the consultation fee is paid.</p>
                  </div>
                  {backFromGateway && (
                    <p className="rounded-md bg-wait-soft px-4 py-3 text-sm text-wait">
                      The payment is not complete yet. If money was taken from your account, wait a minute and refresh this page; it unlocks by itself once the payment reaches us. Otherwise, try again.
                    </p>
                  )}
                  {gatewayReady() && <GatewayPayButton code={code} amountLabel={feeLabel} forVisit />}
                  {qrDataUrl && payHref && (
                    <div className="space-y-4 rounded-md border border-line p-4">
                      <div className="text-center">
                        <p className="font-medium">Pay {feeLabel} by UPI</p>
                        <p className="text-xs text-muted">Scan the QR code or tap below to open your UPI app</p>
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img src={qrDataUrl} alt={`UPI QR code to pay ${feeLabel}`} width={220} height={220} className="mx-auto my-3 rounded border border-line bg-white p-1" />
                        <p className="text-xs text-muted">UPI ID: <strong>{settings.upiId}</strong></p>
                        <a href={payHref} className="button-quiet mt-3 w-full">Open UPI app</a>
                      </div>
                      <div className="border-t border-line pt-4">
                        <UpiReferenceForm code={code} forVisit />
                      </div>
                    </div>
                  )}
                  {!gatewayReady() && !qrDataUrl && (
                    <p className="rounded-md bg-wait-soft px-4 py-3 text-sm text-wait">
                      Online payment is not set up yet.{settings.phone && ` Please call ${settings.phone} to pay the fee.`}
                    </p>
                  )}
                  <p className="text-center text-xs text-muted">
                    Payments follow our <Link href="/refund-policy" className="link">Refund &amp; Cancellation Policy</Link>.
                  </p>
                </>
              )}
            </div>
          ) : ready ? (
            <div className="space-y-3">
              <PatientJoinButton code={code} />
              <p className="flex items-start gap-2 text-xs text-muted">
                <Video size={14} aria-hidden className="mt-0.5 shrink-0" />
                Allow camera and microphone access when your browser asks. You will join a private video room with your doctor.
              </p>
            </div>
          ) : (
            <p className="rounded-md bg-wait-soft px-4 py-3 text-sm text-wait">
              Video calling is not available right now.
              {settings.phone && ` Please call ${settings.phone}.`}
            </p>
          )}

          {saved && <SaveLinkCard visit={saved.details} calendarHref={`/join/${code}/calendar`} reference={visitRef(code)} />}

          {visit.prescription && (
            <div className="border-t border-line pt-4">
              <Link href={`/rx/${visit.prescription.code}`} className="button-quiet w-full">
                <FileText size={16} aria-hidden />
                View prescription
              </Link>
            </div>
          )}
        </section>

        {settings.phone && (
          <p className="text-center text-sm text-muted">
            Need help joining? Call <a href={`tel:${settings.phone}`} className="link">{settings.phone}</a>.
          </p>
        )}
        <PublicFooter className="pt-2" />
      </main>
    </div>
  );
}
