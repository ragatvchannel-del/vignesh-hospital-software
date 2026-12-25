"use client";

import {
  CalendarDays, Clock, FlaskConical, LayoutDashboard, LogOut, MessagesSquare, Package, PanelLeftClose,
  PanelLeftOpen, Receipt, UserCog, UserRound, Users, Video,
  type LucideIcon,
} from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { Mark } from "@/components/mark";
import { ThemeToggle } from "@/components/theme-toggle";
import type { ModuleKey } from "@/config/modules";

/** Remembered in this cookie (read in the staff layout) so the bar is drawn at the right width and nothing jumps. */
const NAV_COOKIE = "nav";

const ICONS: Record<ModuleKey, LucideIcon> = {
  dashboard: LayoutDashboard,
  patients: Users,
  appointments: CalendarDays,
  billing: Receipt,
  stock: Package,
  attendance: Clock,
  lab: FlaskConical,
  crm: MessagesSquare,
  consultation: Video,
  staff: UserCog,
};

/** Each icon gets its own small movement on hover (see globals.css). */
const MOTION: Record<ModuleKey, string> = {
  dashboard: "nav-pop",
  patients: "nav-hop",
  appointments: "nav-wiggle",
  billing: "nav-tilt",
  stock: "nav-hop",
  attendance: "nav-spin",
  lab: "nav-wiggle",
  crm: "nav-pop",
  consultation: "nav-tilt",
  staff: "nav-spin",
};

type Props = {
  items: { key: ModuleKey; href: string; label: string }[];
  user: { name: string; role: string };
  initialCollapsed: boolean;
  signOut: () => Promise<void>;
};

/** Name shown beside an icon-only control while the sidebar is narrow. */
function Tip({ show, children }: { show: boolean; children: React.ReactNode }) {
  if (!show) return null;
  return (
    <span
      role="tooltip"
      className="pointer-events-none absolute top-1/2 left-full z-50 ml-3 -translate-y-1/2 -translate-x-1 rounded-lg bg-ink px-2.5 py-1.5 text-xs font-medium whitespace-nowrap text-surface opacity-0 shadow-lg transition duration-150 group-hover:translate-x-0 group-hover:opacity-100 group-focus-visible:translate-x-0 group-focus-visible:opacity-100"
    >
      <span aria-hidden className="absolute top-1/2 -left-1 size-2 -translate-y-1/2 rotate-45 bg-ink" />
      {children}
    </span>
  );
}

export function StaffNav({ items, user, initialCollapsed, signOut }: Props) {
  const pathname = usePathname();
  const [collapsed, setCollapsed] = useState(initialCollapsed);
  const phoneBar = useRef<HTMLDivElement>(null);

  const toggle = useCallback(() => {
    setCollapsed((was) => {
      const next = !was;
      document.cookie = `${NAV_COOKIE}=${next ? "collapsed" : "open"}; path=/; max-age=31536000; samesite=lax`;
      return next;
    });
  }, []);

  // Ctrl+B (Cmd+B on a Mac) opens and closes the sidebar, as in many apps.
  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "b" && !event.altKey && !event.shiftKey) {
        event.preventDefault();
        toggle();
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [toggle]);

  // Phone bar: bring the open section into view, as the bar scrolls sideways when there are many sections.
  useEffect(() => {
    const bar = phoneBar.current;
    const current = bar?.querySelector<HTMLElement>("[aria-current=page]");
    if (!bar || !current) return;
    bar.scrollTo({ left: current.offsetLeft - (bar.clientWidth - current.offsetWidth) / 2, behavior: "smooth" });
  }, [pathname]);

  function openFromEmptySpace(event: React.MouseEvent) {
    if ((event.target as HTMLElement).closest("a, button, form")) return;
    toggle();
  }

  const isActive = (href: string) => pathname === href || pathname.startsWith(`${href}/`);
  const initial = user.name.trim().charAt(0).toUpperCase();
  const width = collapsed ? "md:w-[4.5rem]" : "md:w-64 md:overflow-x-clip";

  return (
    <>
      {/* Phone: a slim top bar with the hospital name, account and sign out. */}
      <header className="flex h-14 items-center justify-between gap-2 border-b border-line bg-surface px-4 text-muted md:hidden print:hidden">
        <Link href="/dashboard" className="flex min-w-0 items-center gap-2.5 font-semibold text-ink">
          <Mark />
          <span className="truncate">Vignesh Hospital</span>
        </Link>
        <div className="flex shrink-0 items-center">
          <ThemeToggle className="size-11" />
          <Link
            href="/account"
            aria-label={`My account, ${user.name}`}
            className="flex size-11 items-center justify-center rounded-full"
          >
            <span className="flex size-8 items-center justify-center rounded-full bg-brand-soft text-sm font-semibold text-brand-dark">
              {initial || <UserRound size={16} aria-hidden />}
            </span>
          </Link>
          <form action={signOut}>
            <button type="submit" aria-label="Sign out" className="-mr-2 flex size-11 items-center justify-center rounded-lg text-muted">
              <LogOut size={19} aria-hidden />
            </button>
          </form>
        </div>
      </header>

      {/* Phone: every section along the bottom, one tap away. */}
      {items.length > 0 && (
        <nav
          aria-label="Main"
          className="fixed inset-x-0 bottom-0 z-40 border-t border-line bg-surface/95 pb-[env(safe-area-inset-bottom)] text-muted backdrop-blur-md md:hidden print:hidden"
        >
          <div ref={phoneBar} className="no-scrollbar flex items-center gap-1 overflow-x-auto px-2 py-2">
            {items.map(({ key, href, label }) => {
              const Icon = ICONS[key];
              const active = isActive(href);
              return (
                <Link
                  key={key}
                  href={href}
                  aria-current={active ? "page" : undefined}
                  aria-label={active ? undefined : label}
                  className={`group flex h-11 shrink-0 items-center justify-center gap-2 rounded-full transition-colors ${
                    active ? "bg-brand-soft px-4 font-medium text-brand-dark" : "min-w-11 flex-1 active:bg-canvas active:text-ink"
                  }`}
                >
                  <Icon size={20} aria-hidden className={`shrink-0 ${MOTION[key]}`} />
                  {active && <span className="text-sm whitespace-nowrap">{label}</span>}
                </Link>
              );
            })}
          </div>
        </nav>
      )}

      {/* Tablet and computer: the sidebar, wide or narrow. When narrow, a click on any empty part opens it
          (a mouse shortcut; the logo button does the same for keyboards). */}
      <div
        onClick={collapsed ? openFromEmptySpace : undefined}
        className={`hidden border-r border-line bg-surface text-muted transition-[width] duration-200 ease-out md:sticky md:top-0 md:z-30 md:flex md:h-dvh md:flex-col print:hidden ${width} ${collapsed ? "cursor-ew-resize" : ""}`}
      >
        <div className={`flex h-16 shrink-0 items-center gap-2 ${collapsed ? "justify-center" : "justify-between pr-3 pl-5"}`}>
          {collapsed ? (
            // The logo turns into the open icon on hover.
            <button
              type="button"
              onClick={toggle}
              aria-label="Open sidebar"
              aria-expanded={false}
              className="group relative flex size-10 items-center justify-center rounded-lg text-ink hover:bg-canvas"
            >
              <span className="transition duration-150 group-hover:scale-75 group-hover:opacity-0 group-focus-visible:opacity-0"><Mark /></span>
              <PanelLeftOpen size={20} aria-hidden className="absolute scale-75 opacity-0 transition duration-150 group-hover:scale-100 group-hover:opacity-100 group-focus-visible:scale-100 group-focus-visible:opacity-100" />
              <Tip show>Open sidebar <kbd className="ml-1 font-sans opacity-60">Ctrl B</kbd></Tip>
            </button>
          ) : (
            <>
              <Link href="/dashboard" className="flex min-w-0 items-center gap-3 text-base font-semibold tracking-tight whitespace-nowrap text-ink"><Mark />Vignesh Hospital</Link>
              <button
                type="button"
                onClick={toggle}
                aria-label="Close sidebar"
                aria-expanded
                title="Close sidebar (Ctrl B)"
                className="flex size-9 shrink-0 items-center justify-center rounded-lg transition-colors hover:bg-canvas hover:text-ink"
              >
                <PanelLeftClose size={20} aria-hidden />
              </button>
            </>
          )}
        </div>
        <nav aria-label="Sidebar" className={`min-h-0 flex-1 px-3 pt-2 pb-3 ${collapsed ? "overflow-visible" : "overflow-y-auto"}`}>
          {items.map(({ key, href, label }) => {
            const Icon = ICONS[key];
            const active = isActive(href);
            return (
              <Link
                key={key}
                href={href}
                aria-current={active ? "page" : undefined}
                aria-label={collapsed ? label : undefined}
                className={`group relative mb-0.5 flex h-10 items-center gap-3 rounded-lg text-sm transition-colors ${
                  collapsed ? "mx-auto w-10 justify-center" : "px-3"
                } ${active ? "bg-brand-soft font-medium text-brand-dark" : "hover:bg-canvas hover:text-ink"}`}
              >
                <Icon size={18} aria-hidden className={`shrink-0 ${MOTION[key]}`} />
                {!collapsed && <span className="whitespace-nowrap">{label}</span>}
                <Tip show={collapsed}>{label}</Tip>
              </Link>
            );
          })}
        </nav>

        <div className={`border-t border-line text-sm ${collapsed ? "py-3" : "p-3"}`}>
          {collapsed ? (
            <div className="flex flex-col items-center gap-1">
              <Link
                href="/account"
                aria-label={`My account, ${user.name}`}
                className="group relative flex size-10 items-center justify-center rounded-full bg-brand-soft text-sm font-semibold text-brand-dark transition hover:ring-2 hover:ring-brand/30"
              >
                {initial || <UserRound size={18} aria-hidden />}
                <Tip show>
                  {user.name} · {user.role}
                  <span className="block font-normal opacity-70">My account</span>
                </Tip>
              </Link>
              <form action={signOut}>
                <button
                  type="submit"
                  aria-label="Sign out"
                  className="group relative flex size-10 items-center justify-center rounded-lg transition-colors hover:bg-canvas hover:text-ink"
                >
                  <LogOut size={18} aria-hidden className="nav-slide" />
                  <Tip show>Sign out</Tip>
                </button>
              </form>
            </div>
          ) : (
            <div className="flex items-center gap-1">
              <Link
                href="/account"
                title="My account"
                className="flex min-w-0 flex-1 items-center gap-3 rounded-lg p-2 transition-colors hover:bg-canvas"
              >
                <span aria-hidden className="flex size-9 shrink-0 items-center justify-center rounded-full bg-brand-soft font-semibold text-brand-dark">
                  {initial || <UserRound size={16} />}
                </span>
                <span className="min-w-0">
                  <span className="sr-only">My account, </span>
                  <span className="block truncate font-medium text-ink">{user.name}</span>
                  <span className="block truncate text-xs">{user.role}</span>
                </span>
              </Link>
              <form action={signOut}>
                <button
                  type="submit"
                  aria-label="Sign out"
                  title="Sign out"
                  className="group flex size-10 items-center justify-center rounded-lg transition-colors hover:bg-canvas hover:text-ink"
                >
                  <LogOut size={18} aria-hidden className="nav-slide" />
                </button>
              </form>
            </div>
          )}
        </div>
      </div>
    </>
  );
}
