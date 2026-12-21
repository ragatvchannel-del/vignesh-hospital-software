import type { Metadata } from "next";
import { PageHeader } from "@/components/page-header";
import { TemplateForm } from "@/features/crm/forms";
import { CrmNav } from "@/features/crm/parts";
import { dueCount, getTemplates } from "@/features/crm/queries";
import { TEMPLATE_KEYS, TEMPLATES } from "@/features/crm/rules";
import { requireModule } from "@/lib/session";

export const metadata: Metadata = { title: "Message wording" };

export default async function TemplatesPage() {
  const user = await requireModule("crm", ["ADMIN"]);
  const [templates, due] = await Promise.all([getTemplates(), dueCount()]);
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
    </>
  );
}
