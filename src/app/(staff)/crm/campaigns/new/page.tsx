import type { Metadata } from "next";
import Link from "next/link";
import { CenteredPage } from "@/components/centered-page";
import { PageHeader } from "@/components/page-header";
import { CampaignForm } from "@/features/crm/outreach-forms";
import { audienceWhere, CAMPAIGN_LIMIT, describeAudience, parseAudience, VISITED } from "@/features/crm/outreach";
import { db } from "@/lib/db";
import { requireModule } from "@/lib/session";

export const metadata: Metadata = { title: "New campaign" };

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

export default async function NewCampaignPage({ searchParams }: Props) {
  await requireModule("crm", ["ADMIN"]);
  const audience = parseAudience(await searchParams);
  const [people, words, doctors] = await Promise.all([
    db.patient.count({ where: audienceWhere(audience) }),
    describeAudience(audience),
    db.user.findMany({ where: { role: "DOCTOR" }, select: { id: true, name: true }, orderBy: { name: "asc" } }),
  ]);
  const chosen = Object.fromEntries(Object.entries(audience).filter(([, value]) => value !== null).map(([key, value]) => [key, String(value)]));
  const tooMany = people > CAMPAIGN_LIMIT;

  return (
    <CenteredPage>
      <PageHeader title="New campaign"><Link href="/crm/campaigns" className="link">Campaigns</Link> · Choose the people, then write the message</PageHeader>
      <div className="space-y-6">
        <section className="card p-5 sm:p-6">
          <h2 className="mb-4 font-medium">1. Who is it for</h2>
          <form className="grid gap-4 sm:grid-cols-2">
            <label className="label">
              Gender
              <select name="gender" className="field" defaultValue={audience.gender ?? ""}>
                <option value="">Everyone</option><option value="FEMALE">Women</option><option value="MALE">Men</option><option value="OTHER">Other</option>
              </select>
            </label>
            <div className="grid grid-cols-2 gap-4">
              <label className="label">From age<input type="number" name="minAge" min={0} max={120} className="field" defaultValue={audience.minAge ?? ""} /></label>
              <label className="label">To age<input type="number" name="maxAge" min={0} max={120} className="field" defaultValue={audience.maxAge ?? ""} /></label>
            </div>
            <label className="label">
              Last visit
              <select name="visited" className="field" defaultValue={audience.visited}>
                {Object.entries(VISITED).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
              </select>
            </label>
            <label className="label">
              Seen by
              <select name="doctorId" className="field" defaultValue={audience.doctorId ?? ""}>
                <option value="">Any doctor</option>
                {doctors.map((doctor) => <option key={doctor.id} value={doctor.id}>{doctor.name}</option>)}
              </select>
            </label>
            <div className="sm:col-span-2"><button type="submit" className="button-quiet">Count people</button></div>
          </form>
          <p className={`mt-4 rounded-lg px-4 py-3 text-sm ${people === 0 || tooMany ? "bg-wait-soft text-wait" : "bg-brand-soft text-brand-dark"}`} role="status">
            <span className="font-medium">{words}: {people} {people === 1 ? "person" : "people"}.</span>{" "}
            {tooMany ? `Choose ${CAMPAIGN_LIMIT} or fewer.` : "Only patients who agreed to such messages are counted."}
          </p>
        </section>
        <section className="card p-5 sm:p-6">
          <h2 className="mb-4 font-medium">2. The message</h2>
          <CampaignForm audience={chosen} people={tooMany ? 0 : people} />
        </section>
      </div>
    </CenteredPage>
  );
}
