"use client";

import {
  CalendarDays, Clock, FlaskConical, LayoutDashboard, Menu, MessagesSquare, Package, Receipt, UserCog, Users, Video, X,
  type LucideIcon,
} from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { Mark } from "@/components/mark";
import type { ModuleKey } from "@/config/modules";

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

type Props = {
  items: { key: ModuleKey; href: string; label: string }[];
  children: React.ReactNode;
};

export function StaffNav({ items, children }: Props) {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);

  return (
    <div className="bg-pine text-pine-text md:sticky md:top-0 md:flex md:h-dvh md:flex-col print:hidden">
      <div className="flex h-16 items-center justify-between px-5">
        <Link href="/dashboard" className="flex items-center gap-3 text-lg font-semibold text-white focus-visible:outline-white"><Mark />Vignesh Hospital</Link>
        <button
          type="button"
          className="-mr-2 flex size-11 items-center justify-center text-white md:hidden"
          aria-expanded={open}
          aria-controls="staff-menu"
          aria-label={open ? "Close menu" : "Open menu"}
          onClick={() => setOpen(!open)}
        >
          {open ? <X aria-hidden /> : <Menu aria-hidden />}
        </button>
      </div>
      <div id="staff-menu" className={`${open ? "flex" : "hidden"} min-h-0 flex-1 flex-col md:flex`}>
        <nav aria-label="Main" className="flex-1 overflow-y-auto px-3 pb-3">
          {items.map(({ key, href, label }) => {
            const Icon = ICONS[key];
            const active = pathname === href || pathname.startsWith(`${href}/`);
            return (
              <Link
                key={key}
                href={href}
                onClick={() => setOpen(false)}
                aria-current={active ? "page" : undefined}
                className={`mb-0.5 flex h-11 items-center gap-3 rounded-md px-3 text-sm focus-visible:outline-white md:h-10 ${
                  active ? "bg-white font-medium text-pine" : "hover:bg-pine-light hover:text-white"
                }`}
              >
                <Icon size={18} aria-hidden />
                {label}
              </Link>
            );
          })}
        </nav>
        {children}
      </div>
    </div>
  );
}
