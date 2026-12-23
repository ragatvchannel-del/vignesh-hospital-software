import { CalendarDays, FileText, Video } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Mark } from "@/components/mark";
import { StatusBadge } from "@/components/status-badge";
import { SESSION_LABELS } from "@/features/appointments/status";
import { getSettings } from "@/features/billing/queries";
import { videoReady } from "@/features/consultation/daily";
import { visitByJoinCode } from "@/features/consultation/queries";
import { PatientJoinButton } from "@/features/consultation/video-button";
import { dbToDay, formatDay } from "@/lib/dates";
import { PublicFooter } from "@/features/legal/parts";
import { visitDetailsByJoinCode, visitRef } from "@/features/consultation/save-link";
import { SaveLinkCard } from "@/features/consultation/save-link-parts";
import { siteUrl } from "@/lib/site";

export const metadata: Metadata = { title: "Video consultation" };

export default async function JoinCallPage({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  const [visit, settings] = await Promise.all([visitByJoinCode(code), getSettings()]);
  if (!visit) notFound();

  const day = dbToDay(visit.date);
  const cancelled = visit.status === "CANCELLED";
  const ready = videoReady();
  // Until the visit is over, help the patient keep this link for their time.
  const saved = cancelled || visit.status === "DONE" || visit.status === "NO_SHOW" ? null : await visitDetailsByJoinCode(code, await siteUrl(), settings.name);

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
