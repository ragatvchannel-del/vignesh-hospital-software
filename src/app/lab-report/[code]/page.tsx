import { ThemeToggle } from "@/components/theme-toggle";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getSettings } from "@/features/billing/queries";
import { PrintButton } from "@/features/consultation/print-button";
import { PublicFooter } from "@/features/legal/parts";
import { LabReport } from "@/features/lab/parts";
import { reportByCode } from "@/features/lab/queries";

export const metadata: Metadata = { title: "Lab report", robots: { index: false, follow: false } };

export default async function LabReportPage({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  const [order, settings] = await Promise.all([reportByCode(code), getSettings()]);
  if (!order) notFound();

  return (
    <div className="min-h-dvh bg-canvas px-4 pt-3 pb-8 print:bg-white print:p-0">
      <ThemeToggle className="mb-2 ml-auto" />
      <main className="mx-auto max-w-3xl space-y-5">
        <div className="flex justify-end print:hidden">
          <PrintButton label="Print report" />
        </div>
        <LabReport order={order} settings={settings} />
        <PublicFooter className="pt-2 print:hidden" />
      </main>
    </div>
  );
}
