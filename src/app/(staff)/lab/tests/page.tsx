import { ListPlus } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { PageHeader } from "@/components/page-header";
import { formatMoney } from "@/features/billing/money";
import { TestForm } from "@/features/lab/forms";
import { LabNav } from "@/features/lab/parts";
import { listTests } from "@/features/lab/queries";
import { SAMPLE_LABELS, TEST_ROLES } from "@/features/lab/rules";
import { requireModule } from "@/lib/session";

export const metadata: Metadata = { title: "Lab tests" };

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

export default async function LabTestsPage({ searchParams }: Props) {
  await requireModule("lab", TEST_ROLES);
  const added = Number((await searchParams).added) || 0;
  const tests = await listTests();

  return (
    <>
      <PageHeader
        title="Lab"
        actions={<Link href="/lab/tests/starter" className="button-quiet"><ListPlus size={18} aria-hidden />Add common tests</Link>}
      >
        Each test&apos;s price is also on the Lab price list in Billing.
      </PageHeader>
      <LabNav current="/lab/tests" showTests />

      {added > 0 && (
        <p className="mb-5 rounded-lg bg-brand-soft px-4 py-3 text-sm text-brand-dark">
          {added} {added === 1 ? "test" : "tests"} added. Check each test&apos;s normal ranges against your lab&apos;s machine and kits before use.
        </p>
      )}

      <h2 className="mb-3 text-base font-semibold">Tests ({tests.length})</h2>
      {tests.length === 0 ? (
        <p className="card mb-8 p-8 text-center text-muted">
          No tests yet. <Link href="/lab/tests/starter" className="link">Add common tests</Link> in one go, or add your own below.
        </p>
      ) : (
        <ul className="card mb-8 divide-y divide-line">
          {tests.map((test) => (
            <li key={test.id}>
              <Link href={`/lab/tests/${test.id}`} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-1 px-4 py-3 hover:bg-canvas sm:px-5">
                <span className="min-w-0">
                  <span className="block font-medium break-words">
                    {test.service.name}
                    {!test.service.active && <span className="font-normal text-muted"> (not offered)</span>}
                  </span>
                  <span className="block text-sm text-muted">
                    {SAMPLE_LABELS[test.sample]} · {test._count.parameters} {test._count.parameters === 1 ? "parameter" : "parameters"}
                    {test.method && ` · ${test.method}`}
                  </span>
                </span>
                <span className="tabular-nums">{formatMoney(test.service.pricePaise)}</span>
              </Link>
            </li>
          ))}
        </ul>
      )}

      <section className="card p-5 sm:p-6">
        <h2 className="mb-4 text-base font-semibold">Add a test</h2>
        <TestForm />
      </section>
    </>
  );
}
