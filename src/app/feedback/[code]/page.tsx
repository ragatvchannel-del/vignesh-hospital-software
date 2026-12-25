import type { Metadata } from "next";
import { getSettings } from "@/features/billing/queries";
import { feedbackByCode } from "@/features/crm/outreach";
import { PublicFeedbackForm } from "@/features/crm/public-forms";
import { PublicFormPage } from "@/features/crm/public-page";
import { dbToDay, formatDay } from "@/lib/dates";

export const metadata: Metadata = { title: "Your feedback", robots: { index: false, follow: false } };

export default async function FeedbackPage({ params }: { params: Promise<{ code: string }> }) {
  const [feedback, settings] = await Promise.all([feedbackByCode((await params).code), getSettings()]);
  const call = settings.phone && <> You can also call <a href={`tel:${settings.phone.replace(/[^\d+]/g, "")}`} className="link">{settings.phone}</a>.</>;
  return (
    <PublicFormPage hospital={settings.name} subtitle="Tell us about your visit">
      <section className="card p-5 sm:p-6">
        {!feedback ? (
          <><h2 className="text-lg font-semibold">This link does not work</h2><p className="mt-1 text-muted">It may be too old, or part of it is missing.{call}</p></>
        ) : feedback.submittedAt ? (
          <><h2 className="text-lg font-semibold">We have your feedback</h2><p className="mt-1 text-muted">Thank you for telling us.{call}</p></>
        ) : (
          <>
            <p className="mb-5 text-muted">
              Your visit to <span className="font-medium text-ink">{feedback.appointment.doctor.name}</span> on {formatDay(dbToDay(feedback.appointment.date), { weekday: "long", day: "numeric", month: "long" })}
            </p>
            <PublicFeedbackForm code={feedback.code} />
          </>
        )}
      </section>
    </PublicFormPage>
  );
}
