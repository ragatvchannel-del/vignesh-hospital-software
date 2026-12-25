import type { Metadata } from "next";
import Link from "next/link";
import { PageHeader } from "@/components/page-header";
import { dbDayLabel } from "@/features/billing/labels";
import { getSettings } from "@/features/billing/queries";
import { recentAutoMessages } from "@/features/crm/auto-messages";
import { TemplateForm } from "@/features/crm/forms";
import { AutoSettingsForm, TestMessageForm } from "@/features/crm/outreach-forms";
import { CrmNav } from "@/features/crm/parts";
import { dueCount, getTemplates } from "@/features/crm/queries";
import { AUTO_STATUS_LABELS, TEMPLATE_KEYS, TEMPLATES } from "@/features/crm/rules";
import { timerReady, watiReady, watiWording } from "@/features/crm/wati";
import { requireModule } from "@/lib/session";

export const metadata: Metadata = { title: "Message wording" };

export default async function TemplatesPage() {
  const user = await requireModule("crm", ["ADMIN"]);
  const [templates, due, settings, sent] = await Promise.all([getTemplates(), dueCount(), getSettings(), recentAutoMessages()]);
  const keys = [
    { name: "WATI_API_TOKEN", ready: watiReady() },
    { name: "CRON_SECRET", ready: timerReady() },
    { name: "SITE_URL", ready: Boolean(process.env.SITE_URL) },
  ];
  const missing = keys.filter((key) => !key.ready).map((key) => key.name);
  const on = settings.autoReminders || settings.autoFeedback;
  return (
    <>
      <PageHeader title="Message wording">
        What each WhatsApp and SMS message says. Words in braces are filled in for each person.
      </PageHeader>
      <CrmNav role={user.role} current="/crm/templates" due={due} />
      <div className="grid gap-6 xl:grid-cols-2">
        {TEMPLATE_KEYS.map((key) => (
          <section key={key} className="card p-5">
            <h2 className="font-medium">{TEMPLATES[key].label}</h2>
            <p className="mb-3 text-sm text-muted">{TEMPLATES[key].help}</p>
            <TemplateForm templateKey={key} body={templates[key]} fields={TEMPLATES[key].fields} />
          </section>
        ))}
      </div>

      <h2 className="mt-10 mb-1 text-lg font-semibold tracking-tight">Automatic WhatsApp</h2>
      <p className="mb-4 max-w-3xl text-sm text-muted">
        Sends reminders and feedback requests by itself, through Wati, a paid service. Without it, staff send each message with one press, for free.
      </p>
      <div className="grid items-start gap-6 xl:grid-cols-2">
        <section className="card space-y-5 p-5">
          <p className={`rounded-lg px-4 py-3 text-sm ${missing.length || !on ? "bg-wait-soft text-wait" : "bg-brand-soft text-brand-dark"}`}>
            {missing.length ? <>Not working yet. Still to be added on the server: {missing.join(", ")}.</> : on ? "Working. Messages go out between 9 am and 7 pm." : "Ready, but switched off."}
          </p>
          <AutoSettingsForm settings={settings} />
          <div className="border-t border-line pt-5"><TestMessageForm /></div>
        </section>
        <div className="space-y-6">
          <section className="card space-y-4 p-5">
            <div>
              <h3 className="font-medium">Wording to submit in Wati</h3>
              <p className="text-sm text-muted">Make two templates with exactly this text, wait for WhatsApp to approve them, then type their names here. Wording above is only for messages staff send.</p>
            </div>
            {(["REMINDER", "FEEDBACK"] as const).map((kind) => <p key={kind} className="rounded-lg bg-canvas p-3 text-sm break-words select-all">{watiWording(kind)}</p>)}
          </section>
          <section className="card">
            <h3 className="px-5 py-4 font-medium">Last automatic messages</h3>
            {sent.length === 0 ? <p className="border-t border-line px-5 py-6 text-center text-sm text-muted">None sent yet.</p> : (
              <ul className="divide-y divide-line border-t border-line">
                {sent.map((row) => (
                  <li key={row.id} className="px-5 py-3 text-sm">
                    <div className="flex flex-wrap justify-between gap-x-4">
                      <Link href={`/appointments/${row.appointment.id}`} className="link">{row.appointment.patient.name}</Link>
                      <span className={row.status === "ACCEPTED" ? "text-brand-dark" : "text-danger"}>{AUTO_STATUS_LABELS[row.status]}</span>
                    </div>
                    <p className="text-muted">{row.kind === "REMINDER" ? "Reminder" : "Feedback request"}, {dbDayLabel(row.createdAt)}</p>
                    {row.error && <p className="break-words text-danger">{row.error}</p>}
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
