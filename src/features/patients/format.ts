import type { Gender } from "@/generated/prisma/enums";
import { dbToDay, today } from "@/lib/dates";

export const GENDER_LABELS: Record<Gender, string> = { MALE: "Male", FEMALE: "Female", OTHER: "Other" };
export const GENDERS = Object.keys(GENDER_LABELS) as Gender[];
export const BLOOD_GROUPS = ["A+", "A-", "B+", "B-", "AB+", "AB-", "O+", "O-"] as const;

export const patientNumber = (number: number) => `VH-${String(number).padStart(6, "0")}`;

function monthsOld(dateOfBirth: Date) {
  const [year, month, day] = today().split("-").map(Number);
  const [bornYear, bornMonth, bornDay] = dbToDay(dateOfBirth).split("-").map(Number);
  return (year - bornYear) * 12 + (month - bornMonth) - (day < bornDay ? 1 : 0);
}

export const yearsOld = (dateOfBirth: Date) => Math.floor(monthsOld(dateOfBirth) / 12);

export function formatAge(dateOfBirth: Date) {
  const months = monthsOld(dateOfBirth);
  if (months >= 24) return `${Math.floor(months / 12)} years`;
  if (months >= 1) return months === 1 ? "1 month" : `${months} months`;
  return "Under 1 month";
}

/** The non-breaking space keeps the number on one line. */
export const formatPhone = (phone: string) => `${phone.slice(0, 5)}\u00a0${phone.slice(5)}`;
