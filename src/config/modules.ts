import type { Role } from "@/generated/prisma/enums";

/**
 * Every section of the software. This list drives the menu, the dashboard and
 * who may open each page, so access rules live in one place.
 */
export type Module = {
  href: string;
  label: string;
  summary: string;
  roles: Role[];
  /** Absent once the module is built. */
  planned?: { step: number; features: string[] };
};

const EVERYONE: Role[] = ["ADMIN", "DOCTOR", "RECEPTION", "PHARMACY", "ACCOUNTS", "LAB"];

export const MODULES = {
  dashboard: {
    href: "/dashboard",
    label: "Dashboard",
    summary: "Today at a glance",
    roles: EVERYONE,
  },
  patients: {
    href: "/patients",
    label: "Patients",
    summary: "Registration and visit history",
    roles: ["ADMIN", "DOCTOR", "RECEPTION"],
  },
  appointments: {
    href: "/appointments",
    label: "Appointments",
    summary: "Doctor schedules and tokens",
    roles: ["ADMIN", "DOCTOR", "RECEPTION"],
  },
  billing: {
    href: "/billing",
    label: "Billing",
    summary: "Department bills and payments",
    roles: ["ADMIN", "RECEPTION", "PHARMACY", "ACCOUNTS", "LAB"],
  },
  stock: {
    href: "/stock",
    label: "Stock and purchase",
    summary: "Suppliers, batches and expiry",
    roles: ["ADMIN", "PHARMACY", "ACCOUNTS"],
  },
  attendance: {
    href: "/attendance",
    label: "Attendance",
    summary: "Check-in, shifts and leave",
    roles: EVERYONE,
  },
  lab: {
    href: "/lab",
    label: "Lab",
    summary: "Test orders, results and reports",
    roles: ["ADMIN", "DOCTOR", "RECEPTION", "LAB"],
  },
  crm: {
    href: "/crm",
    label: "CRM",
    summary: "Enquiries and follow-ups",
    roles: ["ADMIN", "RECEPTION"],
  },
  consultation: {
    href: "/consultation",
    label: "Online consultation",
    summary: "Video calls and prescriptions",
    roles: ["ADMIN", "DOCTOR"],
  },
  staff: {
    href: "/staff",
    label: "Staff",
    summary: "Accounts and roles",
    roles: ["ADMIN"],
  },
} satisfies Record<string, Module>;

export type ModuleKey = keyof typeof MODULES;

export function canOpen(role: Role, key: ModuleKey) {
  return (MODULES[key].roles as Role[]).includes(role);
}

export function modulesFor(role: Role): (Module & { key: ModuleKey })[] {
  return (Object.keys(MODULES) as ModuleKey[])
    .filter((key) => canOpen(role, key))
    .map((key) => ({ key, ...MODULES[key] }));
}
