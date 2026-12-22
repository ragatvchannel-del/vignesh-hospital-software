import type { Role } from "@/generated/prisma/enums";

export const ROLE_LABELS: Record<Role, string> = {
  ADMIN: "Admin",
  DOCTOR: "Doctor",
  RECEPTION: "Reception",
  PHARMACY: "Pharmacy",
  ACCOUNTS: "Accounts",
  LAB: "Lab",
};

export const ROLES = Object.keys(ROLE_LABELS) as Role[];
