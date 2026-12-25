import type { Metadata } from "next";
import { CenteredPage } from "@/components/centered-page";
import { PageHeader } from "@/components/page-header";
import { SettingsForm } from "@/features/billing/price-forms";
import { getSettings } from "@/features/billing/queries";
import { requireModule } from "@/lib/session";

export const metadata: Metadata = { title: "Bill settings" };

export default async function SettingsPage() {
  await requireModule("billing", ["ADMIN"]);
  return (
    <CenteredPage>
      <PageHeader title="Bill settings">These details are printed on every bill.</PageHeader>
      <SettingsForm settings={await getSettings()} />
    </CenteredPage>
  );
}
