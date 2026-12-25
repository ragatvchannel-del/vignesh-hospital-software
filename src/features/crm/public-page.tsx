import { Mark } from "@/components/mark";
import { ThemeToggle } from "@/components/theme-toggle";
import { PublicFooter } from "@/features/legal/parts";

/** The frame of the short forms patients open from a link. */
export function PublicFormPage({ hospital, subtitle, children }: { hospital: string; subtitle: string; children: React.ReactNode }) {
  return (
    <div className="min-h-dvh bg-canvas px-4 pt-3 pb-8 sm:pb-12">
      <ThemeToggle className="mb-2 ml-auto" />
      <main className="mx-auto max-w-lg space-y-6">
        <header className="flex items-center gap-3">
          <Mark />
          <div>
            <h1 className="text-xl font-semibold">{hospital}</h1>
            <p className="text-sm text-muted">{subtitle}</p>
          </div>
        </header>
        {children}
        <PublicFooter className="pt-2" />
      </main>
    </div>
  );
}
