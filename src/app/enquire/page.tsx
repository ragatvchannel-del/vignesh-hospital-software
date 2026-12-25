import type { Metadata } from "next";
import { connection } from "next/server";
import { getSettings } from "@/features/billing/queries";
import { PublicEnquiryForm } from "@/features/crm/public-forms";
import { PublicFormPage } from "@/features/crm/public-page";

export const metadata: Metadata = { title: "Ask the hospital", description: "Send your question and our staff will call you back.", robots: { index: true } };

export default async function EnquirePage() {
  // Read when someone opens the page, so a changed name or phone shows at once.
  await connection();
  const settings = await getSettings();
  return (
    <PublicFormPage hospital={settings.name} subtitle="Ask us anything; our staff will call you back">
      <section className="card p-5 sm:p-6"><PublicEnquiryForm /></section>
      <p className="rounded-lg bg-danger-soft px-4 py-3 text-sm font-medium text-danger">
        In an emergency, do not wait for our call. Call 108 or go to the nearest hospital at once.
      </p>
      {settings.phone && (
        <p className="text-center text-sm text-muted">Need an answer now? Call <a href={`tel:${settings.phone.replace(/[^\d+]/g, "")}`} className="link">{settings.phone}</a></p>
      )}
    </PublicFormPage>
  );
}
