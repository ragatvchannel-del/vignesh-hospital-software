import { Star } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { PageHeader } from "@/components/page-header";
import { dbDayLabel } from "@/features/billing/labels";
import { CopyLink } from "@/features/consultation/copy-link";
import { MessageButtons } from "@/features/crm/message-buttons";
import { feedbackReceived, feedbackToAsk, ratingSummary } from "@/features/crm/outreach";
import { CrmNav, pillStyle } from "@/features/crm/parts";
import { dueCount, getTemplates, hospitalValues } from "@/features/crm/queries";
import { complaintNumber, fillTemplate, LOW_RATING, RATING_LABELS } from "@/features/crm/rules";
import { formatPhone, patientNumber } from "@/features/patients/format";
import { addDays, dbToDay, formatDay, today } from "@/lib/dates";
import { requireModule } from "@/lib/session";
import { siteUrl } from "@/lib/site";

export const metadata: Metadata = { title: "Feedback" };

/** The rest open with one press, so the ratings stay easy to reach on a phone. */
const SHOWN = 10;

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

export default async function FeedbackPage({ searchParams }: Props) {
  const user = await requireModule("crm");
  const params = await searchParams;
  const low = params.show === "low";
  const [visits, received, summary, templates, hospital, due, site] = await Promise.all([
    feedbackToAsk(), feedbackReceived(low), ratingSummary(addDays(today(), -90)), getTemplates(), hospitalValues(), dueCount(), siteUrl(),
  ]);
  const waiting = visits.filter((visit) => visit.feedback?.askedAt);
  // One request a week is enough, about the latest visit.
  const asked = new Set(waiting.map((visit) => visit.patient.id));
  const unasked = visits.filter((visit) => {
    if (asked.has(visit.patient.id)) return false;
    asked.add(visit.patient.id);
    return true;
  });

  const list = (rows: typeof visits) => (
    <ul className="divide-y divide-line">
      {rows.map((visit) => {
        if (!visit.feedback) return null;
        const link = `${site}/feedback/${visit.feedback.code}`;
        const text = fillTemplate(templates.FEEDBACK, { ...hospital, name: visit.patient.name, doctor: visit.doctor.name, link });
        return (
          <li key={visit.id} className="space-y-2.5 px-4 py-3.5 sm:px-5">
            <div>
              <p className="break-words">
                <Link href={`/patients/${visit.patient.id}`} className="link">{visit.patient.name}</Link>
                <span className="ml-2 text-sm text-muted">{patientNumber(visit.patient.number)}, {formatPhone(visit.patient.phone)}</span>
              </p>
              <p className="text-sm">{formatDay(dbToDay(visit.date))}, {visit.doctor.name}{visit.feedback.askedAt && <span className="text-muted"> · asked {dbDayLabel(visit.feedback.askedAt)}</span>}</p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <MessageButtons compact phone={visit.patient.phone} text={text} log={{ patientId: visit.patient.id, feedbackId: visit.feedback.id }} />
              <CopyLink url={link} compact />
            </div>
          </li>
        );
      })}
    </ul>
  );

  return (
    <>
      <PageHeader title="Feedback">Ask patients how their visit was, and see what they said</PageHeader>
      <CrmNav role={user.role} current="/crm/feedback" due={due} />

      <div className="grid items-start gap-6 lg:grid-cols-2">
        <div className="space-y-6">
          <section>
            <h2 className="text-base font-semibold">Ask for feedback ({unasked.length})</h2>
            <p className="mb-3 text-sm text-muted">Patients seen in the last 7 days. Each gets their own link, about the latest visit.</p>
            <div className="card">{unasked.length ? list(unasked.slice(0, SHOWN)) : <p className="p-8 text-center text-muted">Nobody left to ask.</p>}</div>
            {unasked.length > SHOWN && (
              <details className="card mt-4">
                <summary className="px-5 py-4 font-medium">{unasked.length - SHOWN} more</summary>
                <div className="border-t border-line">{list(unasked.slice(SHOWN))}</div>
              </details>
            )}
          </section>
          {waiting.length > 0 && (
            <details className="card">
              <summary className="px-5 py-4 font-medium">Asked, no answer yet ({waiting.length})</summary>
              <div className="border-t border-line">{list(waiting)}</div>
            </details>
          )}
        </div>

        <div className="space-y-6">
          <section className="card p-5">
            <h2 className="font-medium">Last 90 days</h2>
            {summary.average === null ? <p className="mt-2 text-sm text-muted">No ratings yet.</p> : (
              <>
                <p className="mt-2 mb-4"><span className="text-3xl font-semibold tracking-tight">{summary.average.toFixed(1)}</span> <span className="text-muted">of 5, from {summary.total} {summary.total === 1 ? "patient" : "patients"}</span></p>
                <ul className="space-y-2 text-sm">
                  {summary.counts.map(({ rating, count }) => (
                    <li key={rating} className="grid grid-cols-[5.5rem_minmax(0,1fr)_2rem] items-center gap-3">
                      <span>{RATING_LABELS[rating]}</span>
                      <span className="h-2 rounded-full bg-canvas" aria-hidden><span className="block h-full rounded-full bg-brand" style={{ width: `${(count / summary.total) * 100}%` }} /></span>
                      <span className="text-right tabular-nums">{count}</span>
                    </li>
                  ))}
                </ul>
              </>
            )}
          </section>

          <section>
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-base font-semibold">What patients said</h2>
              <div className="flex gap-1.5" role="group" aria-label="Show">
                <Link href="/crm/feedback" aria-current={!low ? "page" : undefined} className={pillStyle(!low)}>All</Link>
                <Link href="/crm/feedback?show=low" aria-current={low ? "page" : undefined} className={pillStyle(low)}>Unhappy</Link>
              </div>
            </div>
            {received.length === 0 ? <p className="card p-8 text-center text-muted">{low ? "No unhappy patients." : "No answers yet."}</p> : (
              <ul className="card divide-y divide-line">
                {received.map((row) => (
                  <li key={row.id} className="px-4 py-3.5 sm:px-5">
                    <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
                      <Link href={`/patients/${row.patient.id}`} className="link">{row.patient.name}</Link>
                      <span className={`inline-flex items-center gap-1 text-sm font-medium ${row.rating! <= LOW_RATING ? "text-danger" : "text-ink"}`}>
                        <Star size={14} aria-hidden />{row.rating} · {RATING_LABELS[row.rating!]}
                      </span>
                    </div>
                    {row.comment && <p className="mt-1 break-words whitespace-pre-line">{row.comment}</p>}
                    <p className="mt-1 text-sm text-muted">
                      {row.appointment.doctor.name}, {formatDay(dbToDay(row.appointment.date))}
                      {row.complaint && <> · <Link href={`/crm/complaints/${row.complaint.id}`} className="link">Complaint {complaintNumber(row.complaint.number)}</Link></>}
                    </p>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      </div>
    </>
  );
}
