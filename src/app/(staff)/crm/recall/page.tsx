import { CalendarPlus } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { PageHeader } from "@/components/page-header";
import { MessageButtons } from "@/features/crm/message-buttons";
import { CallBackButton, StopButton } from "@/features/crm/outreach-forms";
import { lapsedPatients, missedVisits, RECALL_MONTHS, RECALL_SHOWN } from "@/features/crm/outreach";
import { CrmNav, LastSent, pillStyle } from "@/features/crm/parts";
import { dueCount, getTemplates, hospitalValues } from "@/features/crm/queries";
import { fillTemplate } from "@/features/crm/rules";
import { formatPhone, patientNumber } from "@/features/patients/format";
import { dbToDay, formatDay } from "@/lib/dates";
import { requireModule } from "@/lib/session";

export const metadata: Metadata = { title: "Call back" };

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

export default async function RecallPage({ searchParams }: Props) {
  const user = await requireModule("crm");
  const params = await searchParams;
  const months = RECALL_MONTHS.find((option) => String(option) === params.months) ?? null;
  const all = params.all === "yes";
  const [missed, lapsed, templates, hospital, due] = await Promise.all([
    months ? Promise.resolve([]) : missedVisits(),
    months ? lapsedPatients(months, all) : Promise.resolve({ total: 0, patients: [] }),
    getTemplates(), hospitalValues(), dueCount(),
  ]);

  return (
    <>
      <PageHeader title="Call back">Patients who did not come, or have not come for a long time</PageHeader>
      <CrmNav role={user.role} current="/crm/recall" due={due} />

      <div className="mb-5 flex flex-wrap gap-1.5" role="group" aria-label="Show">
        <Link href="/crm/recall" aria-current={!months ? "page" : undefined} className={pillStyle(!months)}>Missed an appointment</Link>
        {RECALL_MONTHS.map((option) => (
          <Link key={option} href={`/crm/recall?months=${option}`} aria-current={option === months ? "page" : undefined} className={pillStyle(option === months)}>
            Not seen for {option} months
          </Link>
        ))}
      </div>

      {!months ? (
        <section>
          <h2 className="text-base font-semibold">Missed in the last 30 days ({missed.length})</h2>
          <p className="mb-3 text-sm text-muted">Someone who has come or booked again since is not shown.</p>
          {missed.length === 0 ? <p className="card p-8 text-center text-muted">Nobody missed an appointment.</p> : (
            <ul className="card divide-y divide-line">
              {missed.map((row) => {
                const day = dbToDay(row.date);
                const text = fillTemplate(templates.MISSED_VISIT, { ...hospital, name: row.patient.name, doctor: row.doctor.name, date: formatDay(day, { day: "numeric", month: "long" }) });
                return (
                  <li key={row.id} className="space-y-3 px-4 py-4 sm:px-5">
                    <div>
                      <p className="break-words">
                        <Link href={`/patients/${row.patient.id}`} className="link">{row.patient.name}</Link>
                        <span className="ml-2 text-sm text-muted">{patientNumber(row.patient.number)}, {formatPhone(row.patient.phone)}</span>
                      </p>
                      <p className="text-sm">
                        <Link href={`/appointments/${row.id}`} className="hover:underline">{formatDay(day)}, {row.doctor.name}</Link>
                        {row.status === "BOOKED" && <span className="text-wait"> · never marked as arrived</span>}
                      </p>
                      <LastSent sent={row.crmActivities[0]} />
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <Link href={`/appointments/new?patient=${row.patient.id}&doctor=${row.doctor.id}`} className="button button-small"><CalendarPlus size={16} aria-hidden />Book again</Link>
                      <MessageButtons compact blocked={row.patient.noMessages} phone={row.patient.phone} text={text} log={{ patientId: row.patient.id, appointmentId: row.id }} />
                      {row.patient.followUps[0]
                        ? <span className="text-sm text-muted">On the follow-up list for {formatDay(dbToDay(row.patient.followUps[0].dueDate))}</span>
                        : <CallBackButton patientId={row.patient.id} purpose="MISSED_VISIT" />}
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      ) : (
        <section>
          <h2 className="text-base font-semibold">Not seen for {months} months or more ({lapsed.total})</h2>
          <p className="mb-3 text-sm text-muted">
            {all ? "Everyone, even those contacted lately. " : "Leaves out anyone contacted in the last 30 days or already on the follow-up list. "}
            <Link href={`/crm/recall?months=${months}${all ? "" : "&all=yes"}`} className="link">{all ? "Hide those contacted lately" : "Show everyone"}</Link>
          </p>
          {lapsed.patients.length === 0 ? <p className="card p-8 text-center text-muted">Nobody to invite back right now.</p> : (
            <ul className="card divide-y divide-line">
              {lapsed.patients.map((patient) => {
                const last = patient.appointments[0];
                const text = fillTemplate(templates.RECALL, { ...hospital, name: patient.name, date: formatDay(dbToDay(last.date), { day: "numeric", month: "long", year: "numeric" }) });
                return (
                  <li key={patient.id} className="space-y-3 px-4 py-4 sm:px-5">
                    <div>
                      <p className="break-words">
                        <Link href={`/patients/${patient.id}`} className="link">{patient.name}</Link>
                        <span className="ml-2 text-sm text-muted">{patientNumber(patient.number)}, {formatPhone(patient.phone)}</span>
                      </p>
                      <p className="text-sm">Last seen {formatDay(dbToDay(last.date))} by {last.doctor.name}</p>
                      <LastSent sent={patient.crmActivities[0]} />
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <MessageButtons compact phone={patient.phone} text={text} log={{ patientId: patient.id }} />
                      <CallBackButton patientId={patient.id} purpose="RECALL" />
                      <StopButton patientId={patient.id} what="all" />
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
          {lapsed.total > RECALL_SHOWN && <p className="mt-3 text-sm text-muted">Showing the {RECALL_SHOWN} seen most recently. More appear as you contact these.</p>}
        </section>
      )}
    </>
  );
}
