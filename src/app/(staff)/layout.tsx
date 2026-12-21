import { Search } from "lucide-react";
import Link from "next/link";
import { StaffNav } from "@/components/staff-nav";
import { modulesFor } from "@/config/modules";
import { ROLE_LABELS } from "@/config/roles";
import { logout } from "@/features/auth/actions";
import { requireSignedIn } from "@/lib/session";

/** Shared so the search bar always lines up with the page below it. */
const CONTENT_WIDTH = "mx-auto max-w-[120rem] px-4 sm:px-6 lg:px-8";

export default async function StaffLayout({ children }: { children: React.ReactNode }) {
  const user = await requireSignedIn();
  const items = user.mustChangePassword
    ? []
    : modulesFor(user.role).map(({ key, href, label }) => ({ key, href, label }));

  const showSearch = items.some((item) => item.key === "patients");

  return (
    <div className="min-h-dvh md:grid md:grid-cols-[15rem_minmax(0,1fr)] print:block">
      <StaffNav items={items}>
        <div className="border-t border-pine-light p-5 text-sm">
          <p className="font-medium break-words text-white">{user.name}</p>
          <p>{ROLE_LABELS[user.role]}</p>
          <div className="mt-2 flex gap-4">
            <Link href="/account" className="py-1 text-white underline underline-offset-4 focus-visible:outline-white">My account</Link>
            <form action={logout}>
              <button type="submit" className="py-1 text-white underline underline-offset-4 focus-visible:outline-white">Sign out</button>
            </form>
          </div>
        </div>
      </StaffNav>
      <div className="min-w-0">
        {showSearch && (
          <form action="/patients" role="search" className="sticky top-0 z-20 border-b border-line bg-surface print:hidden">
            <div className={`flex h-16 items-center ${CONTENT_WIDTH}`}>
              <label className="relative w-full max-w-md">
                <span className="sr-only">Find a patient</span>
                <Search size={18} aria-hidden className="pointer-events-none absolute top-3 left-3 text-muted" />
                <input
                  name="q"
                  type="search"
                  placeholder="Find a patient by name, phone or VH number"
                  className="field mt-0 pl-10"
                />
              </label>
            </div>
          </form>
        )}
        <main className={`py-6 md:py-7 ${CONTENT_WIDTH}`}>{children}</main>
      </div>
    </div>
  );
}
