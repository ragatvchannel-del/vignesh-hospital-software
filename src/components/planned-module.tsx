import { PageHeader } from "@/components/page-header";
import { MODULES, type Module, type ModuleKey } from "@/config/modules";
import { requireModule } from "@/lib/session";

/** Stands in for a module until it is built. */
export async function PlannedModule({ module: key }: { module: ModuleKey }) {
  await requireModule(key);
  const { label, summary, planned }: Module = MODULES[key];
  return (
    <>
      <PageHeader title={label}>{summary}</PageHeader>
      <section className="max-w-xl card p-5">
        <h2 className="font-medium">Not built yet. Planned for step {planned?.step}.</h2>
        <ul className="mt-3 list-disc space-y-1 pl-5 text-muted">
          {planned?.features.map((feature) => <li key={feature}>{feature}</li>)}
        </ul>
      </section>
    </>
  );
}
