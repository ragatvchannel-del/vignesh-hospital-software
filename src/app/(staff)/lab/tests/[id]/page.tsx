import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { PageHeader } from "@/components/page-header";
import { TestForm } from "@/features/lab/forms";
import { getTest } from "@/features/lab/queries";
import { TEST_ROLES } from "@/features/lab/rules";
import { requireModule } from "@/lib/session";

export const metadata: Metadata = { title: "Lab test" };

type Props = {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

export default async function LabTestPage({ params, searchParams }: Props) {
  await requireModule("lab", TEST_ROLES);
  const test = await getTest((await params).id);
  if (!test) notFound();
  const added = (await searchParams).added === "1";

  return (
    <>
      <PageHeader title={test.service.name}>
        <Link href="/lab/tests" className="link">All lab tests</Link>
      </PageHeader>
      {added && <p className="mb-5 rounded-lg bg-brand-soft px-4 py-3 text-sm text-brand-dark">Test added. It can be ordered now.</p>}
      <section className="card p-5 sm:p-6">
        <TestForm
          test={{
            id: test.id, name: test.service.name, pricePaise: test.service.pricePaise, sample: test.sample,
            method: test.method, active: test.service.active, parameters: test.parameters,
          }}
        />
      </section>
    </>
  );
}
