import type { Metadata } from "next";
import Link from "next/link";
import { PageHeader } from "@/components/page-header";
import { StarterForm } from "@/features/lab/forms";
import { TEST_ROLES } from "@/features/lab/rules";
import { db } from "@/lib/db";
import { requireModule } from "@/lib/session";

export const metadata: Metadata = { title: "Add common lab tests" };

export default async function StarterTestsPage() {
  await requireModule("lab", TEST_ROLES);
  const existing = await db.labTest.findMany({ select: { service: { select: { name: true } } } });

  return (
    <>
      <PageHeader title="Add common lab tests">
        Tick the tests your lab does and type each price. <Link href="/lab/tests" className="link">Back to lab tests</Link>
      </PageHeader>
      <p className="mb-5 rounded-md bg-wait-soft px-4 py-3 text-sm text-wait">
        The normal ranges are typical adult values. Check each one against the kit insert of your lab&apos;s machine, and change it on the test&apos;s page if yours differs.
      </p>
      <StarterForm existing={existing.map((test) => test.service.name.toLowerCase())} />
    </>
  );
}
