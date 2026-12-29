import { ArrowLeft, CheckCircle2, ExternalLink, XCircle } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { PageHeader } from "@/components/page-header";
import { getSettings } from "@/features/billing/queries";
import { toggleDoctorOnline } from "@/features/consultation/actions";
import { gatewayMode, gatewayReady } from "@/features/consultation/cashfree";
import { CopyLink } from "@/features/consultation/copy-link";
import { videoReady } from "@/features/consultation/daily";
import { SETTINGS_ROLES } from "@/features/consultation/rules";
import { OnlineSettingsForm } from "@/features/consultation/settings-form";
import { db } from "@/lib/db";
import { requireModule } from "@/lib/session";
import { siteUrl } from "@/lib/site";

export const metadata: Metadata = { title: "Online consultation settings" };

export default async function ConsultationSettingsPage() {
  await requireModule("consultation", SETTINGS_ROLES);
  const [settings, doctors, origin] = await Promise.all([
    getSettings(),
    db.user.findMany({
      where: { role: "DOCTOR", active: true },
      select: { id: true, name: true, speciality: true, onlineConsult: true },
      orderBy: { name: "asc" },
    }),
    siteUrl(),
  ]);

  const dailyOk = videoReady();
  const cashfreeOk = gatewayReady();
  const bookUrl = `${origin}/customer-booking`;

  return (
    <>
      <PageHeader
        title="Online consultation settings"
        actions={
          <Link href="/consultation" className="button-quiet">
            <ArrowLeft size={16} aria-hidden />Back
          </Link>
        }
      >
        Configure public online booking, fee, UPI details, and doctors.
      </PageHeader>

      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_22rem]">
        <div className="space-y-6">
          <OnlineSettingsForm settings={settings} />

          <section className="card p-5 sm:p-6">
            <h2 className="text-base font-semibold">Doctors available online</h2>
            <p className="mt-1 mb-4 text-sm text-muted">
              Only ticked doctors appear on the public booking page. Patients can book only the dates and times opened in Online times.
            </p>
            {doctors.length === 0 ? (
              <p className="text-sm text-muted">No active doctors found.</p>
            ) : (
              <ul className="divide-y divide-line">
                {doctors.map((doctor) => (
                  <li key={doctor.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                    <div>
                      <p className="font-medium">{doctor.name}</p>
                      {doctor.speciality && <p className="text-sm text-muted">{doctor.speciality}</p>}
                    </div>
                    <form action={toggleDoctorOnline}>
                      <input type="hidden" name="doctorId" value={doctor.id} />
                      <input type="hidden" name="enabled" value={doctor.onlineConsult ? "no" : "yes"} />
                      <button
                        type="submit"
                        className={doctor.onlineConsult ? "button button-small" : "button-quiet button-small"}
                      >
                        {doctor.onlineConsult ? "Enabled" : "Enable"}
                      </button>
                    </form>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>

        <aside className="space-y-6">
          <section className="card space-y-3 p-5">
            <h2 className="text-base font-medium">Integrations</h2>
            <div className="flex items-start gap-2.5 text-sm">
              {dailyOk ? (
                <CheckCircle2 size={18} aria-hidden className="mt-0.5 shrink-0 text-brand" />
              ) : (
                <XCircle size={18} aria-hidden className="mt-0.5 shrink-0 text-danger" />
              )}
              <div>
                <p className="font-medium">Daily.co video calls</p>
                <p className="text-xs text-muted">
                  {dailyOk ? `Connected (${process.env.DAILY_DOMAIN}.daily.co)` : "Missing DAILY_API_KEY or DAILY_DOMAIN in .env"}
                </p>
              </div>
            </div>
            <div className="flex items-start gap-2.5 text-sm">
              {cashfreeOk ? (
                <CheckCircle2 size={18} aria-hidden className="mt-0.5 shrink-0 text-brand" />
              ) : (
                <XCircle size={18} aria-hidden className="mt-0.5 shrink-0 text-muted" />
              )}
              <div>
                <p className="font-medium">Cashfree gateway (optional)</p>
                <p className="text-xs text-muted">
                  {cashfreeOk ? `Connected (${gatewayMode()})` : "Not set. Patients can pay by UPI and you confirm here."}
                </p>
              </div>
            </div>
          </section>

          <section className="card space-y-3 p-5">
            <h2 className="text-base font-medium">Public booking link</h2>
            <p className="break-all text-sm text-muted">{bookUrl}</p>
            <div className="flex flex-wrap gap-2">
              <CopyLink url={bookUrl} compact />
              <Link href="/customer-booking" target="_blank" className="button-quiet button-small">
                <ExternalLink size={15} aria-hidden />Open
              </Link>
            </div>
          </section>
        </aside>
      </div>
    </>
  );
}
