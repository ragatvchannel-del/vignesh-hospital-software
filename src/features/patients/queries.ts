import "server-only";
import type { Prisma } from "@/generated/prisma/client";
import { db } from "@/lib/db";

export const PATIENTS_PER_PAGE = 25;

function searchFilter(query: string): Prisma.PatientWhereInput {
  const text = query.trim();
  if (!text) return {};
  const number = /^(?:vh[\s-]*)?0*(\d{1,9})$/i.exec(text);
  const digits = text.replace(/[\s+-]/g, "");
  return {
    OR: [
      ...(number ? [{ number: Number(number[1]) }] : []),
      // A +91 or 0 in front should still find the ten digits we store.
      ...(/^\d{4,13}$/.test(digits) ? [{ phone: { contains: digits.slice(-10) } }] : []),
      // Every word must match, in any order.
      { AND: text.split(/\s+/).map((word) => ({ name: { contains: word, mode: "insensitive" as const } })) },
    ],
  };
}

export async function findPatients(query: string, page = 1) {
  const where = searchFilter(query);
  const [patients, total] = await Promise.all([
    db.patient.findMany({
      where,
      select: { id: true, number: true, name: true, gender: true, dateOfBirth: true, phone: true },
      orderBy: { number: "desc" },
      skip: (page - 1) * PATIENTS_PER_PAGE,
      take: PATIENTS_PER_PAGE,
    }),
    db.patient.count({ where }),
  ]);
  return { patients, total };
}
