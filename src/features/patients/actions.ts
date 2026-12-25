"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import { convertEnquiry } from "@/features/crm/convert";
import { writeAudit } from "@/lib/audit";
import { dayToDb, dbToDay, isDay, today } from "@/lib/dates";
import { db } from "@/lib/db";
import { requireModule } from "@/lib/session";
import { BLOOD_GROUPS, GENDERS, patientNumber, yearsOld } from "./format";

export type PatientFormState =
  | {
      error?: string;
      values: Record<string, string>;
      duplicates?: { id: string; label: string }[];
    }
  | undefined;

/** Accepts "+91 98765 43210", "098765 43210" and so on; keeps ten digits. */
const phone = z
  .string()
  .transform((value) => value.replace(/[\s()-]/g, "").replace(/^(\+91|91(?=\d{10}$)|0)/, ""))
  .refine((value) => /^\d{10}$/.test(value), "Enter a 10-digit phone number.");
const optionalText = (max: number) => z.string().trim().max(max, "One of the fields is too long.").transform((v) => v || null);

const schema = z.object({
  name: z.string().trim().min(2, "Enter the patient's name.").max(100, "The name is too long."),
  gender: z.enum(GENDERS, "Choose a gender."),
  dateOfBirth: z
    .string()
    .refine((v) => v === "" || (isDay(v) && v <= today()), "Enter a date of birth that is not in the future."),
  age: z.string().trim().regex(/^(\d{1,2}|1[01]\d|120)?$/, "Enter an age from 0 to 120."),
  phone,
  altPhone: z.union([z.literal("").transform(() => null), phone], "Enter a 10-digit second phone number, or leave it empty."),
  address: optionalText(300),
  bloodGroup: z.union([z.literal("").transform(() => null), z.enum(BLOOD_GROUPS)]),
  allergies: optionalText(300),
  notes: optionalText(1000),
  referrerId: z.string().max(50).transform((v) => v || null),
  offers: z.enum(["yes", ""]),
  noMessages: z.enum(["yes", ""]),
});

export async function savePatient(_: PatientFormState, form: FormData): Promise<PatientFormState> {
  const user = await requireModule("patients", ["ADMIN", "RECEPTION"]);
  const values = Object.fromEntries(Object.keys(schema.shape).map((key) => [key, String(form.get(key) ?? "")]));
  const parsed = schema.safeParse(values);
  if (!parsed.success) return { error: parsed.error.issues[0].message, values };
  const { age, dateOfBirth, offers, noMessages, ...details } = parsed.data;
  if (!dateOfBirth && !age) return { error: "Enter the date of birth or the age.", values };

  const id = String(form.get("id") ?? "");
  const before = id ? await db.patient.findUnique({ where: { id } }) : null;
  if (id && !before) return { error: "This patient could not be found.", values };

  if (details.referrerId && !(await db.referrer.findUnique({ where: { id: details.referrerId } }))) return { error: "Choose who referred them from the list.", values };

  let dob = dateOfBirth ? dayToDb(dateOfBirth) : dayToDb(`${Number(today().slice(0, 4)) - Number(age)}${today().slice(4).replace("-02-29", "-02-28")}`);
  // Saving other details must not move an approximate date each time.
  if (!dateOfBirth && before?.dobEstimated && yearsOld(before.dateOfBirth) === Number(age)) dob = before.dateOfBirth;
  const data = {
    ...details, dateOfBirth: dob, dobEstimated: !dateOfBirth,
    noMessages: noMessages === "yes",
    // Keep the day they first agreed; asking for no messages also ends it.
    offersAgreedAt: offers === "yes" && noMessages !== "yes" ? (before?.offersAgreedAt ?? new Date()) : null,
  };

  if (!before && form.get("confirmNew") !== "yes") {
    const matches = await db.patient.findMany({
      where: { phone: data.phone },
      select: { id: true, number: true, name: true },
      orderBy: { number: "asc" },
      take: 10,
    });
    if (matches.length > 0) {
      return { values, duplicates: matches.map((m) => ({ id: m.id, label: `${m.name} (${patientNumber(m.number)})` })) };
    }
  }

  const savedId = await db.$transaction(async (tx) => {
    const saved = before
      ? await tx.patient.update({ where: { id }, data })
      : await tx.patient.create({ data });
    const snapshot = (p: typeof saved) => ({
      name: p.name, gender: p.gender, dateOfBirth: dbToDay(p.dateOfBirth), phone: p.phone, altPhone: p.altPhone,
      address: p.address, bloodGroup: p.bloodGroup, allergies: p.allergies, notes: p.notes,
      referrerId: p.referrerId, offers: Boolean(p.offersAgreedAt), noMessages: p.noMessages,
    });
    await writeAudit(tx, {
      userId: user.id,
      action: before ? "patient.update" : "patient.register",
      entity: "Patient",
      entityId: saved.id,
      details: before ? { before: snapshot(before), after: snapshot(saved) } : snapshot(saved),
    });
    // Registered from a CRM enquiry: link the two.
    const enquiryId = String(form.get("enquiryId") ?? "");
    if (!before && enquiryId) await convertEnquiry(tx, enquiryId, saved, user.id);
    return saved.id;
  });
  redirect(`/patients/${savedId}`);
}
