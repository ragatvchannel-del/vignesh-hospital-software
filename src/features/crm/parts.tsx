import { Check, MessageCircle, MessageSquareText, NotebookPen, Phone, RefreshCw } from "lucide-react";
import Link from "next/link";
import type { CrmActivityKind, EnquiryStatus, Role } from "@/generated/prisma/enums";
import { patientNumber, formatPhone } from "@/features/patients/format";
import { dbDayLabel } from "@/features/billing/labels";
import { dbToDay, formatDay, today } from "@/lib/dates";
import { CloseFollowUpForm } from "./forms";
import { MessageButtons } from "./message-buttons";
import type { FollowUpRow } from "./queries";
import { ACTIVITY_LABELS, enquiryNumber, fillTemplate, PURPOSE_LABELS, STATUS_LABELS, STATUS_STYLES, type TemplateKey } from "./rules";

const SECTIONS = [
  { href: "/crm", label: "Overview", roles: null },
  { href: "/crm/enquiries", label: "Enquiries", roles: null },
  { href: "/crm/follow-ups", label: "Follow-ups", roles: null },
  { href: "/crm/reminders", label: "Reminders", roles: null },
  { href: "/crm/recall", label: "Call back", roles: null },
  { href: "/crm/feedback", label: "Feedback", roles: null },
  { href: "/crm/complaints", label: "Complaints", roles: null },
  { href: "/crm/campaigns", label: "Campaigns", roles: null },
  { href: "/crm/referrals", label: "Referrals", roles: null },
  { href: "/crm/reports", label: "Reports", roles: ["ADMIN"] },
  { href: "/crm/templates", label: "Messages", roles: ["ADMIN"] },
] as const;

export function CrmNav({ role, current, due = 0 }: { role: Role; current: string; due?: number }) {
  const sections = SECTIONS.filter((section) => !section.roles || (section.roles as readonly Role[]).includes(role));
  return (
    <nav aria-label="CRM sections" className="no-scrollbar mb-6 flex overflow-x-auto overflow-y-hidden border-b border-line md:flex-wrap">
      {sections.map(({ href, label }) => (
        <Link
          key={href}
          href={href}
          aria-current={href === current ? "page" : undefined}
          className={`-mb-px flex shrink-0 items-center gap-2 border-b-2 px-2.5 py-2.5 text-sm md:px-2 xl:px-2.5 2xl:px-3.5 font-medium ${
            href === current ? "border-brand text-brand-dark" : "border-transparent text-muted hover:text-ink"
          }`}
        >
          {label}
          {href === "/crm/follow-ups" && due > 0 && <span className="rounded-full bg-wait-soft px-2 py-0.5 text-xs text-wait">{due}</span>}
        </Link>
      ))}
    </nav>
  );
}

export function EnquiryBadge({ status }: { status: EnquiryStatus }) {
  return <span className={`badge ${STATUS_STYLES[status]}`}>{STATUS_LABELS[status]}</span>;
}

/** "Overdue by 3 days", "Today", "Tomorrow" or the date. */
export function DueText({ day }: { day: string }) {
  const now = today();
  if (day === now) return <span className="font-medium text-wait">Today</span>;
  if (day < now) {
    const days = Math.round((Date.parse(now) - Date.parse(day)) / 86_400_000);
    return <span className="font-medium text-danger">Overdue {days === 1 ? "1 day" : `${days} days`}</span>;
  }
  const tomorrow = new Date(Date.parse(now) + 86_400_000).toISOString().slice(0, 10);
  return <span className="text-muted">{day === tomorrow ? "Tomorrow" : formatDay(day)}</span>;
}

/** When the last WhatsApp or SMS was sent, and by whom. */
export function LastSent({ sent }: { sent?: { kind: CrmActivityKind; createdAt: Date; user: { name: string } } }) {
  if (!sent) return <span className="text-sm text-muted">Not sent yet</span>;
  return (
    <span className="inline-flex items-center gap-1 text-sm text-brand-dark">
      <Check size={14} className="shrink-0" aria-hidden />{ACTIVITY_LABELS[sent.kind]} sent by {sent.user.name}, {dbDayLabel(sent.createdAt)}
    </span>
  );
}

/** The round filter links above a list. */
export const pillStyle = (on: boolean) =>
  `rounded-full border px-3 py-1 text-sm ${on ? "border-brand bg-brand-soft font-medium text-brand-dark" : "border-line bg-surface text-muted hover:text-ink"}`;

type Templates = Record<TemplateKey, string>;
type Hospital = { hospital: string; phone: string };

/** Who a follow-up is about, with a link to their page. */
function personOf(row: FollowUpRow) {
  if (row.patient) return { ...row.patient, href: `/patients/${row.patient.id}`, number: patientNumber(row.patient.number) };
  if (row.enquiry) return { ...row.enquiry, href: `/crm/enquiries/${row.enquiry.id}`, number: enquiryNumber(row.enquiry.number) };
  return null;
}

/** A list of open follow-ups, each with message buttons and a way to close it. */
export function FollowUpList({ rows, templates, hospital, showPerson = true, empty }: {
  rows: FollowUpRow[]; templates: Templates; hospital: Hospital; showPerson?: boolean; empty: string;
}) {
  if (rows.length === 0) return <p className="card p-8 text-center text-muted">{empty}</p>;
  const now = today();
  return (
    <ul className="card divide-y divide-line">
      {rows.map((row) => {
        const person = personOf(row);
        const day = dbToDay(row.dueDate);
        const message = person && fillTemplate(row.purpose === "ENQUIRY" ? templates.ENQUIRY_THANKS : templates.FOLLOW_UP, {
          ...hospital, name: person.name, purpose: row.purpose === "RECALL" ? "next visit" : PURPOSE_LABELS[row.purpose].toLowerCase(), interest: "your enquiry",
        });
        return (
          <li key={row.id} className="px-4 py-4 sm:px-5">
            <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-1">
              <div className="min-w-0">
                {showPerson && person && (
                  <p className="break-words">
                    <Link href={person.href} className="link">{person.name}</Link>
                    <span className="ml-2 text-sm text-muted">{person.number}, {formatPhone(person.phone)}</span>
                  </p>
                )}
                <p className={showPerson ? "text-sm" : "font-medium"}>
                  {PURPOSE_LABELS[row.purpose]}
                  {row.note && <span className="text-muted"> · {row.note}</span>}
                </p>
              </div>
              <div className="text-right text-sm">
                <DueText day={day} />
                {row.assignedTo && <p className="text-muted">{row.assignedTo.name}</p>}
              </div>
            </div>
            <div className="mt-3 flex flex-wrap items-start gap-2">
              {person && message && (
                <MessageButtons compact blocked={row.patient?.noMessages} phone={person.phone} text={message} log={row.patient ? { patientId: row.patient.id } : { enquiryId: row.enquiry!.id }} />
              )}
              <details className="group w-full sm:w-auto sm:flex-1">
                <summary className="button button-small w-fit">Close follow-up</summary>
                <div className="mt-3 max-w-md rounded-lg border border-line p-3">
                  <CloseFollowUpForm id={row.id} minDate={now} />
                </div>
              </details>
            </div>
          </li>
        );
      })}
    </ul>
  );
}

/** Closed follow-ups: what happened and who did it. */
export function ClosedFollowUps({ rows, showPerson = true }: { rows: FollowUpRow[]; showPerson?: boolean }) {
  if (rows.length === 0) return null;
  return (
    <ul className="card divide-y divide-line">
      {rows.map((row) => {
        const person = personOf(row);
        return (
          <li key={row.id} className="px-4 py-3 text-sm sm:px-5">
            <div className="flex flex-wrap justify-between gap-x-4">
              <p className="min-w-0 break-words">
                {showPerson && person && <><Link href={person.href} className="link">{person.name}</Link> · </>}
                {PURPOSE_LABELS[row.purpose]}, due {formatDay(dbToDay(row.dueDate))}
              </p>
              <span className={row.status === "DONE" ? "text-brand-dark" : "text-muted"}>{row.status === "DONE" ? "Done" : "Not needed"}</span>
            </div>
            <p className="text-muted">
              {row.outcome}
              {row.doneBy && <> · {row.doneBy.name}</>}
              {row.doneAt && <>, {dbDayLabel(row.doneAt)}</>}
            </p>
          </li>
        );
      })}
    </ul>
  );
}

const ICONS: Record<CrmActivityKind, typeof Phone> = {
  NOTE: NotebookPen, CALL: Phone, WHATSAPP: MessageCircle, SMS: MessageSquareText, STATUS: RefreshCw,
};

type Activity = { id: string; kind: CrmActivityKind; text: string; createdAt: Date; user: { name: string } };

/** Everything said and done with a person, newest first. */
export function Timeline({ items }: { items: Activity[] }) {
  if (items.length === 0) return <p className="px-5 py-6 text-center text-sm text-muted">Nothing recorded yet.</p>;
  return (
    <ol className="divide-y divide-line">
      {items.map((item) => {
        const Icon = ICONS[item.kind];
        return (
          <li key={item.id} className="flex gap-3 px-4 py-3 sm:px-5">
            <span className="mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-full bg-canvas text-muted"><Icon size={16} aria-hidden /></span>
            <div className="min-w-0 flex-1">
              <p className="text-sm text-muted">
                <span className="font-medium text-ink">{ACTIVITY_LABELS[item.kind]}</span> · {item.user.name}, {dbDayLabel(item.createdAt)}
              </p>
              <p className="break-words whitespace-pre-line">{item.text}</p>
            </div>
          </li>
        );
      })}
    </ol>
  );
}
