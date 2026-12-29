import { CalendarClock, ExternalLink, MessageCircle, Settings, Video } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { PageHeader } from "@/components/page-header";
import { StatusBadge } from "@/components/status-badge";
import { formatMoney } from "@/features/billing/money";
import { FEE_LABELS, FEE_STYLES, feeBlocksJoin } from "@/features/consultation/rules";
import { getSettings } from "@/features/billing/queries";
import { CopyLink } from "@/features/consultation/copy-link";
import { videoReady } from "@/features/consultation/daily";
import { checkingPaymentCount, onlineConsultations } from "@/features/consultation/queries";
import { timeLabel, visitTimes } from "@/features/consultation/save-link";
import { DoctorJoinButton } from "@/features/consultation/video-button";
import { whatsappLink } from "@/features/crm/rules";
import { dbToDay } from "@/lib/dates";
import { requireModule } from "@/lib/session";
import { siteUrl } from "@/lib/site";

export const metadata: Metadata = { title: "Online consultation" };

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

export default async function ConsultationPage({ searchParams }: Props) {
  const user = await requireModule("consultation");
  const isAdmin = user.role === "ADMIN";
  const showPast = (await searchParams).past === "1";

  const [visits, settings, origin, pendingPayments] = await Promise.all([
    onlineConsultations(user, showPast),
    getSettings(),
    siteUrl(),
    isAdmin ? checkingPaymentCount() : Promise.resolve(0),
  ]);

  const times = await visitTimes(visits.map((v) => ({ id: v.id, doctorId: v.doctor.id, day: dbToDay(v.date), session: v.session })));
  const ready = videoReady();
  const bookUrl = `${origin}/customer-booking`;

  return (
    <>
      <PageHeader
        title="Online consultation"
        actions={
          <div className="flex flex-wrap gap-2">
            <Link href="/consultation/times" className="button-quiet">
              <CalendarClock size={16} aria-hidden />Online times
            </Link>
            {isAdmin && (
              <Link href="/consultation/bookings" className="button-quiet">
                Online bookings{pendingPayments > 0 ? ` (${pendingPayments})` : ""}
              </Link>
            )}
            {isAdmin && (
              <Link href="/consultation/settings" className="button-quiet">
                <Settings size={16} aria-hidden />Settings
              </Link>
            )}
            {isAdmin && (
              <Link href="/appointments/new" className="button">Book online visit</Link>
            )}
          </div>
        }
      >
        Video calls and digital prescriptions via Daily.co.
      </PageHeader>

      {!ready && (
        <p className="mb-5 rounded-lg bg-wait-soft px-4 py-3 text-sm text-wait">
          Video calling is not configured yet. Add <code>DAILY_API_KEY</code> and <code>DAILY_DOMAIN</code> to <code>.env</code> and restart the server.
        </p>
      )}

      {isAdmin && settings.onlineEnabled && (
        <div className="card mb-6 flex flex-wrap items-center justify-between gap-4 p-4">
          <div className="min-w-0">
            <p className="text-sm font-medium">Patient booking page is live</p>
            <p className="truncate text-sm text-muted">{bookUrl}</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <CopyLink url={bookUrl} compact />
            <Link href="/customer-booking" target="_blank" className="button-quiet button-small">
              <ExternalLink size={15} aria-hidden />Open page
            </Link>
          </div>
        </div>
      )}

      {pendingPayments > 0 && isAdmin && (
        <div className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-lg bg-wait-soft px-4 py-3 text-sm text-wait">
          <span>
            <strong>{pendingPayments}</strong> online {pendingPayments === 1 ? "booking is" : "bookings are"} waiting for UPI payment verification.
          </span>
          <Link href="/consultation/bookings?status=CHECKING_PAYMENT" className="font-medium underline underline-offset-4">
            Review payments
          </Link>
        </div>
      )}

      <div className="mb-4 flex items-center justify-between gap-3">
        <h2 className="text-base font-semibold">{showPast ? "All online consultations" : "Today & upcoming"}</h2>
        <Link href={showPast ? "/consultation" : "/consultation?past=1"} className="link text-sm">
          {showPast ? "Show upcoming only" : "Show past visits"}
        </Link>
      </div>

      {visits.length === 0 ? (
        <div className="card p-8 text-center text-muted">
          <Video size={28} aria-hidden className="mx-auto mb-2 text-control" />
          <p>{showPast ? "No online consultations yet." : "No upcoming online consultations."}</p>
        </div>
      ) : (
        <ul className="card divide-y divide-line overflow-hidden">
          {visits.map((visit) => {
            const when = timeLabel(times.get(visit.id)!);
            const joinUrl = visit.joinCode ? `${origin}/join/${visit.joinCode}` : null;
            const feeDue = visit.status !== "CANCELLED" && feeBlocksJoin(visit.feeStatus);
            return (
              <li key={visit.id} className="flex flex-col gap-3 p-5 lg:flex-row lg:items-center lg:justify-between">
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-lg font-semibold tabular-nums text-brand">#{visit.token}</span>
                    <Link href={`/appointments/${visit.id}`} className="font-medium underline-offset-4 hover:underline">
                      {visit.patient.name}
                    </Link>
                    <StatusBadge status={visit.status} />
                    {feeDue && visit.feeStatus && (
                      <span className={`badge ${FEE_STYLES[visit.feeStatus]}`}>{FEE_LABELS[visit.feeStatus]}</span>
                    )}
                  </div>
                  <p className="text-sm text-muted">
                    {when} · {visit.doctor.name}
                  </p>
                  {visit.reason && <p className="text-sm">{visit.reason}</p>}
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {visit.status !== "CANCELLED" && ready && (
                    <DoctorJoinButton appointmentId={visit.id} compact />
                  )}
                  {joinUrl && visit.status !== "CANCELLED" && (
                    <>
                      <CopyLink url={joinUrl} label="Copy join link" compact />
                      <a
                        href={whatsappLink(
                          visit.patient.phone,
                          `Dear ${visit.patient.name}, your online consultation with ${visit.doctor.name} is on ${when}, token ${visit.token}. ${feeDue ? `Please pay the consultation fee of ${formatMoney(visit.feePaise ?? 0)} on this page, then join there: ` : "Join here: "}${joinUrl}`,
                        )}
                        target="_blank"
                        rel="noreferrer"
                        className="button-quiet button-small text-whatsapp hover:border-whatsapp"
                      >
                        <MessageCircle size={15} aria-hidden />WhatsApp
                      </a>
                    </>
                  )}
                  {visit.prescription && (
                    <Link href={`/rx/${visit.prescription.code}`} target="_blank" className="button-quiet button-small">
                      View Rx
                    </Link>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </>
  );
}
