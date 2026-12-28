import { ThemeToggle } from "@/components/theme-toggle";
import Link from "next/link";
import { Mail, MapPin, Phone } from "lucide-react";
import { Mark } from "@/components/mark";
import { POLICY_LINKS, POLICY_UPDATED } from "./policy";

type Hospital = { name: string; address: string | null; phone: string | null; email: string | null };

/** Links to the policy pages, shown at the bottom of every page patients see. */
export function PublicFooter({ className = "" }: { className?: string }) {
  return (
    <footer className={`print:hidden ${className}`}>
      <nav aria-label="Policies" className="flex flex-wrap justify-center gap-x-5 gap-y-2 text-sm text-muted">
        {POLICY_LINKS.map((link) => (
          <Link key={link.href} href={link.href} className="hover:text-ink hover:underline">{link.label}</Link>
        ))}
      </nav>
    </footer>
  );
}

/** The hospital's contact details, as entered in Bill settings. */
export function ContactDetails({ hospital }: { hospital: Hospital }) {
  const { address, phone, email } = hospital;
  if (!address && !phone && !email) {
    return <p className="text-muted">Please contact the hospital reception for help.</p>;
  }
  return (
    <div><ul className="space-y-2.5">
      {address && (
        <li className="flex gap-2.5"><MapPin size={18} className="mt-0.5 shrink-0 text-brand" aria-hidden /><span className="whitespace-pre-line">{address}</span></li>
      )}
      {phone && (
        <li className="flex gap-2.5"><Phone size={18} className="mt-0.5 shrink-0 text-brand" aria-hidden /><a href={`tel:${phone.replace(/[^\d+]/g, "")}`} className="link">{phone}</a></li>
      )}
      {email && (
        <li className="flex gap-2.5"><Mail size={18} className="mt-0.5 shrink-0 text-brand" aria-hidden /><a href={`mailto:${email}`} className="link">{email}</a></li>
      )}
    </ul></div>
  );
}

/** The frame of a policy page: hospital name, title, date, text and the links. */
export function PolicyPage({ hospital, title, intro, children, dated = true }: {
  hospital: Hospital;
  title: string;
  intro?: React.ReactNode;
  children: React.ReactNode;
  dated?: boolean;
}) {
  return (
    <div className="min-h-dvh bg-canvas px-4 pt-3 pb-8 sm:pb-12">
      <ThemeToggle className="mb-2 ml-auto" />
      <main className="mx-auto max-w-3xl space-y-6">
        <header className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <Mark />
            <span className="text-lg font-semibold">{hospital.name}</span>
          </div>
          <Link href="/customer-booking" className="button-quiet button-small">Book online consultation</Link>
        </header>

        <article className="card space-y-6 p-6 sm:p-8">
          <div className="space-y-2 border-b border-line pb-5">
            <h1 className="text-2xl font-semibold">{title}</h1>
            {dated && <p className="text-sm text-muted">Last updated {POLICY_UPDATED}</p>}
            {intro && <div className="text-muted">{intro}</div>}
          </div>
          <div className="space-y-6 leading-relaxed">{children}</div>
        </article>

        <PublicFooter />
        <p className="text-center text-xs text-muted">© {new Date().getFullYear()} {hospital.name}</p>
      </main>
    </div>
  );
}

/** One numbered part of a policy. */
export function Part({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="space-y-2.5">
      <h2 className="text-lg font-semibold">{title}</h2>
      <div className="space-y-2.5 [&>ul]:space-y-1.5 [&>ul>li]:ml-5 [&>ul>li]:list-disc [&>ul>li]:pl-1">{children}</div>
    </section>
  );
}
