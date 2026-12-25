import { ArrowRight, type LucideIcon } from "lucide-react";
import Link from "next/link";

type Props = {
  title: string;
  icon: LucideIcon;
  link?: { href: string; label: string };
  /** Shown in place of the content when there is nothing to list yet. */
  empty?: string | false;
  children: React.ReactNode;
};

/** Turns once when the pointer enters the card, and back when it leaves. */
const SPIN = "transition-transform duration-700 ease-in-out group-hover/panel:rotate-360 motion-reduce:transition-none motion-reduce:group-hover/panel:rotate-0";

export function Panel({ title, icon: Icon, link, empty, children }: Props) {
  return (
    <section className="group/panel card flex min-w-0 flex-col">
      <header className="flex flex-wrap items-center justify-between gap-2 px-5 pt-5 pb-3">
        <h2 className="flex items-center gap-2.5 text-base font-semibold">
          {!empty && <Icon size={20} aria-hidden className={`shrink-0 text-brand ${SPIN}`} />}
          {title}
        </h2>
        {link && (
          <Link href={link.href} className="link inline-flex items-center gap-1 text-sm">
            {link.label}<ArrowRight size={16} aria-hidden />
          </Link>
        )}
      </header>
      {empty ? (
        <div className="flex flex-1 flex-col items-center justify-center gap-3 px-5 pt-6 pb-10 text-center text-muted">
          <span aria-hidden className={`flex size-12 items-center justify-center rounded-full bg-brand-soft text-brand ${SPIN}`}>
            <Icon size={22} />
          </span>
          <p className="max-w-xs text-sm">{empty}</p>
        </div>
      ) : children}
    </section>
  );
}
