import { Check } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { PageHeader } from "@/components/page-header";
import { SESSION_LABELS } from "@/features/appointments/status";
import { dbDayLabel } from "@/features/billing/labels";
import { formatMoney } from "@/features/billing/money";
import { billNumber } from "@/features/billing/rules";
import { MessageButtons } from "@/features/crm/message-buttons";
import { CrmNav } from "@/features/crm/parts";
import { appointmentsToRemind, billsToRemind, dueCount, getTemplates, hospitalValues, tomorrow } from "@/features/crm/queries";
import { ACTIVITY_LABELS, fillTemplate } from "@/features/crm/rules";
import { formatPhone, patientNumber } from "@/features/patients/format";
import { addDays, dbToDay, formatDay, isDay, toDay, today } from "@/lib/dates";
import { requireModule } from "@/lib/session";

export const metadata: Metadata = { title: "Reminders" };

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };
type Sent = { kind: keyof typeof ACTIVITY_LABELS; createdAt: Date; user: { name: string } } | undefined;

function LastSent({ sent }: { sent: Sent }) {
  if (!sent) return <span className="text-sm text-muted">Not sent yet</span>;
  return (
    <span className="inline-flex items-center gap-1 text-sm text-brand-dark">
      <Check size={14} aria-hidden />{ACTIVITY_LABELS[sent.kind]} sent by {sent.user.name}, {dbDayLabel(sent.createdAt)}
    </span>
  );
}

export default async function RemindersPage({ searchParams }: Props) {
  const user = await requireModule("crm");
  const params = await searchParams;
  const now = today();
  const day = typeof params.date === "string" && isDay(params.date) && params.date >= now ? params.date : tomorrow();
  const [appointments, bills, templates, hospital, due] = await Promise.all([
    appointmentsToRemind(day), billsToRemind(), getTemplates(), hospitalValues(), dueCount(),
  ]);
  const unsent = appointments.filter((row) => !row.crmActivities[0]).length;
  const dayName = day === now ? "today" : day === addDays(now, 1) ? "tomorrow" : formatDay(day, { weekday: "long", day: "numeric", month: "short" });

  return (
    <>
      <PageHeader title="Reminders">Messages go from your own WhatsApp or phone; each one sent is noted here</PageHeader>
      <CrmNav role={user.role} current="/crm/reminders" due={due} />

      <section className="mb-8">
        <div className="mb-3 flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold">Appointments {dayName} ({appointments.length})</h2>
            {appointments.length > 0 && (
              <p className={`text-sm ${unsent ? "text-wait" : "text-brand-dark"}`}>{unsent ? `${unsent} still to remind` : "Everyone has been reminded"}</p>
            )}
          </div>
          <form className="flex items-end gap-2">
            <label className="label">Day<input type="date" name="date" className="field" min={now} defaultValue={day} /></label>
            <button type="submit" className="button-quiet">Show</button>
          </form>
        </div>
        {appointments.length === 0 ? (
          <p className="card p-8 text-center text-muted">No booked appointments {dayName}.</p>
        ) : (
          <ul className="card divide-y divide-line">
            {appointments.map((row) => {
              const text = fillTemplate(templates.APPOINTMENT_REMINDER, {
                ...hospital, name: row.patient.name, doctor: row.doctor.name, token: String(row.token),
                date: formatDay(dbToDay(row.date), { weekday: "long", day: "numeric", month: "long" }),
                session: SESSION_LABELS[row.session].toLowerCase(),
              });
              return (
                <li key={row.id} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 px-4 py-3.5 sm:px-5">
                  <div className="min-w-0">
                    <p className="break-words">
                      <Link href={`/appointments/${row.id}`} className="link">{row.patient.name}</Link>
                      <span className="ml-2 text-sm text-muted">{patientNumber(row.patient.number)}, {formatPhone(row.patient.phone)}</span>
                    </p>
                    <p className="text-sm">{row.doctor.name} · {SESSION_LABELS[row.session]}, token {row.token}</p>
                    <LastSent sent={row.crmActivities[0]} />
                  </div>
                  <MessageButtons compact phone={row.patient.phone} text={text} log={{ appointmentId: row.id, patientId: row.patient.id }} />
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <section>
        <h2 className="mb-3 text-base font-semibold">Bills with money due ({bills.length})</h2>
        {bills.length === 0 ? (
          <p className="card p-8 text-center text-muted">No unpaid bills with a phone number.</p>
        ) : (
          <ul className="card divide-y divide-line">
            {bills.map((bill) => {
              const dueAmount = formatMoney(bill.totalPaise - bill.paidPaise);
              const text = fillTemplate(templates.BILL_DUE, { ...hospital, name: bill.customerName, amount: dueAmount, bill: billNumber(bill) });
              return (
                <li key={bill.id} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 px-4 py-3.5 sm:px-5">
                  <div className="min-w-0">
                    <p className="break-words">
                      <Link href={`/billing/${bill.id}`} className="link">{bill.customerName}</Link>
                      <span className="ml-2 text-sm text-muted">{billNumber(bill)}, {formatPhone(bill.customerPhone!)}</span>
                    </p>
                    <p className="text-sm"><span className="font-medium text-wait">{dueAmount} due</span> · billed {formatDay(toDay(bill.createdAt))}</p>
                    <LastSent sent={bill.crmActivities[0]} />
                  </div>
                  <MessageButtons compact phone={bill.customerPhone!} text={text} log={{ billId: bill.id, patientId: bill.patientId ?? undefined }} />
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </>
  );
}
