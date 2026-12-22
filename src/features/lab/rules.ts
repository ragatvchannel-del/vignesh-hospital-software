import type { Gender, LabFlag, LabOrderStatus, Role, SampleType } from "@/generated/prisma/enums";

/* Who may do what. Everyone listed in MODULES.lab can see orders and reports. */

/** Ask for tests. */
export const ORDER_ROLES: Role[] = ["ADMIN", "DOCTOR", "RECEPTION", "LAB"];
/** Collect samples, enter results, finish and correct reports. */
export const WORK_ROLES: Role[] = ["ADMIN", "LAB"];
/** Keep the list of tests, their parameters, ranges and prices. */
export const TEST_ROLES: Role[] = ["ADMIN", "LAB"];
/** Cancel an order that is not reported yet. */
export const CANCEL_ROLES: Role[] = ["ADMIN", "RECEPTION", "LAB"];

export const SAMPLE_LABELS: Record<SampleType, string> = {
  BLOOD: "Blood",
  URINE: "Urine",
  STOOL: "Stool",
  SWAB: "Swab",
  SPUTUM: "Sputum",
  OTHER: "Other",
};
export const SAMPLES = Object.keys(SAMPLE_LABELS) as SampleType[];

export const STATUS_LABELS: Record<LabOrderStatus, string> = {
  ORDERED: "Sample to collect",
  COLLECTED: "Results to enter",
  REPORTED: "Report ready",
  CANCELLED: "Cancelled",
};
export const STATUSES = Object.keys(STATUS_LABELS) as LabOrderStatus[];

export const FLAG_LABELS: Record<LabFlag, string> = { LOW: "Low", HIGH: "High", ABNORMAL: "Abnormal" };

export const labNumber = (number: number) => `LAB-${String(number).padStart(6, "0")}`;

export const MAX_PARAMETERS = 40;
export const MAX_TESTS_PER_ORDER = 30;

/** "13.5", "-2", "0.30". Results such as "<0.01" or "Positive" are text. */
export const isNumber = (text: string) => /^-?\d{1,9}(\.\d{1,4})?$/.test(text.trim());

/** The range printed on the report. */
export function rangeText(row: { low: string | null; high: string | null; normalText: string | null }) {
  if (row.normalText) return row.normalText;
  if (row.low && row.high) return `${row.low} – ${row.high}`;
  if (row.high) return `Up to ${row.high}`;
  if (row.low) return `${row.low} and above`;
  return "";
}

/** The range for this patient: the women's range when one is given. */
export function rangeFor(
  parameter: { low: string | null; high: string | null; femaleLow: string | null; femaleHigh: string | null },
  gender: Gender,
) {
  const female = gender === "FEMALE" && (parameter.femaleLow || parameter.femaleHigh);
  return female
    ? { low: parameter.femaleLow, high: parameter.femaleHigh }
    : { low: parameter.low, high: parameter.high };
}

/**
 * Numbers with a range are flagged by the range alone. Anything else is
 * flagged only when the lab marks it abnormal.
 */
export function flagFor(value: string, range: { low: string | null; high: string | null }, markedAbnormal: boolean): LabFlag | null {
  const text = value.trim();
  if (text === "") return null;
  if (isNumber(text) && (range.low || range.high)) {
    const number = Number(text);
    if (range.low && number < Number(range.low)) return "LOW";
    if (range.high && number > Number(range.high)) return "HIGH";
    return markedAbnormal ? "ABNORMAL" : null;
  }
  return markedAbnormal ? "ABNORMAL" : null;
}

/* ───────────── Common tests, offered once so the lab need not type them ───────────── */

export type StarterParameter = {
  name: string; unit?: string; low?: string; high?: string; femaleLow?: string; femaleHigh?: string; normalText?: string;
};
export type StarterTest = { name: string; sample: SampleType; method?: string; parameters: StarterParameter[] };

const result = (normalText: string, name = "Result"): StarterParameter => ({ name, normalText });

/** Typical adult ranges. The lab checks them against its own machine and kits before use. */
export const STARTER_TESTS: StarterTest[] = [
  {
    name: "Complete blood count (CBC)", sample: "BLOOD", parameters: [
      { name: "Haemoglobin", unit: "g/dL", low: "13.0", high: "17.0", femaleLow: "12.0", femaleHigh: "15.0" },
      { name: "Total WBC count", unit: "cells/cumm", low: "4000", high: "11000" },
      { name: "Neutrophils", unit: "%", low: "40", high: "75" },
      { name: "Lymphocytes", unit: "%", low: "20", high: "40" },
      { name: "Eosinophils", unit: "%", low: "1", high: "6" },
      { name: "Monocytes", unit: "%", low: "2", high: "10" },
      { name: "Basophils", unit: "%", low: "0", high: "2" },
      { name: "RBC count", unit: "million/cumm", low: "4.5", high: "5.5", femaleLow: "3.8", femaleHigh: "4.8" },
      { name: "Packed cell volume (PCV)", unit: "%", low: "40", high: "50", femaleLow: "36", femaleHigh: "46" },
      { name: "MCV", unit: "fL", low: "83", high: "101" },
      { name: "MCH", unit: "pg", low: "27", high: "32" },
      { name: "MCHC", unit: "g/dL", low: "31.5", high: "34.5" },
      { name: "Platelet count", unit: "lakhs/cumm", low: "1.5", high: "4.1" },
    ],
  },
  { name: "ESR", sample: "BLOOD", method: "Westergren", parameters: [{ name: "ESR", unit: "mm/hr", low: "0", high: "15", femaleLow: "0", femaleHigh: "20" }] },
  { name: "Blood sugar - fasting (FBS)", sample: "BLOOD", parameters: [{ name: "Glucose, fasting", unit: "mg/dL", low: "70", high: "100" }] },
  { name: "Blood sugar - post-prandial (PPBS)", sample: "BLOOD", parameters: [{ name: "Glucose, 2 hours after food", unit: "mg/dL", low: "70", high: "140" }] },
  { name: "Blood sugar - random (RBS)", sample: "BLOOD", parameters: [{ name: "Glucose, random", unit: "mg/dL", low: "70", high: "140" }] },
  {
    name: "HbA1c", sample: "BLOOD", method: "HPLC", parameters: [
      { name: "HbA1c", unit: "%", high: "5.6", normalText: "Below 5.7 (5.7 – 6.4 prediabetes, 6.5 and above diabetes)" },
    ],
  },
  {
    name: "Lipid profile", sample: "BLOOD", parameters: [
      { name: "Total cholesterol", unit: "mg/dL", high: "199", normalText: "Below 200" },
      { name: "Triglycerides", unit: "mg/dL", high: "149", normalText: "Below 150" },
      { name: "HDL cholesterol", unit: "mg/dL", low: "40", femaleLow: "50" },
      { name: "LDL cholesterol", unit: "mg/dL", high: "99", normalText: "Below 100" },
      { name: "VLDL cholesterol", unit: "mg/dL", high: "30" },
      { name: "Total cholesterol / HDL ratio", high: "5.0" },
    ],
  },
  {
    name: "Renal function test (RFT)", sample: "BLOOD", parameters: [
      { name: "Blood urea", unit: "mg/dL", low: "15", high: "40" },
      { name: "Serum creatinine", unit: "mg/dL", low: "0.7", high: "1.3", femaleLow: "0.6", femaleHigh: "1.1" },
      { name: "Uric acid", unit: "mg/dL", low: "3.5", high: "7.2", femaleLow: "2.6", femaleHigh: "6.0" },
      { name: "Sodium", unit: "mmol/L", low: "135", high: "145" },
      { name: "Potassium", unit: "mmol/L", low: "3.5", high: "5.1" },
      { name: "Chloride", unit: "mmol/L", low: "98", high: "107" },
    ],
  },
  {
    name: "Liver function test (LFT)", sample: "BLOOD", parameters: [
      { name: "Total bilirubin", unit: "mg/dL", low: "0.3", high: "1.2" },
      { name: "Direct bilirubin", unit: "mg/dL", low: "0", high: "0.3" },
      { name: "Indirect bilirubin", unit: "mg/dL", low: "0.1", high: "1.0" },
      { name: "SGOT (AST)", unit: "U/L", high: "40" },
      { name: "SGPT (ALT)", unit: "U/L", high: "40" },
      { name: "Alkaline phosphatase", unit: "U/L", low: "40", high: "130" },
      { name: "Total protein", unit: "g/dL", low: "6.4", high: "8.3" },
      { name: "Albumin", unit: "g/dL", low: "3.5", high: "5.2" },
      { name: "Globulin", unit: "g/dL", low: "2.0", high: "3.5" },
    ],
  },
  {
    name: "Thyroid profile (T3, T4, TSH)", sample: "BLOOD", parameters: [
      { name: "T3", unit: "ng/mL", low: "0.8", high: "2.0" },
      { name: "T4", unit: "µg/dL", low: "5.1", high: "14.1" },
      { name: "TSH", unit: "µIU/mL", low: "0.27", high: "4.2" },
    ],
  },
  { name: "Serum calcium", sample: "BLOOD", parameters: [{ name: "Calcium", unit: "mg/dL", low: "8.6", high: "10.2" }] },
  { name: "C-reactive protein (CRP)", sample: "BLOOD", parameters: [{ name: "CRP", unit: "mg/L", high: "6", normalText: "Up to 6" }] },
  { name: "Blood group and Rh type", sample: "BLOOD", parameters: [{ name: "Blood group" }, { name: "Rh type" }] },
  { name: "Dengue NS1 antigen", sample: "BLOOD", method: "Rapid card test", parameters: [result("Negative")] },
  { name: "Malaria antigen", sample: "BLOOD", method: "Rapid card test", parameters: [result("Negative")] },
  { name: "HBsAg", sample: "BLOOD", method: "Rapid card test", parameters: [result("Non-reactive")] },
  {
    name: "Widal test", sample: "BLOOD", method: "Slide agglutination", parameters: [
      result("Below 1:80", "S. Typhi O"),
      result("Below 1:80", "S. Typhi H"),
      result("Below 1:80", "S. Paratyphi AH"),
      result("Below 1:80", "S. Paratyphi BH"),
    ],
  },
  {
    name: "Urine routine examination", sample: "URINE", parameters: [
      { name: "Colour", normalText: "Pale yellow" },
      { name: "Appearance", normalText: "Clear" },
      { name: "pH", low: "4.6", high: "8.0" },
      { name: "Specific gravity", low: "1.005", high: "1.030" },
      { name: "Protein", normalText: "Nil" },
      { name: "Sugar", normalText: "Nil" },
      { name: "Ketones", normalText: "Nil" },
      { name: "Pus cells", unit: "/hpf", normalText: "0 – 5" },
      { name: "Red blood cells", unit: "/hpf", normalText: "Nil" },
      { name: "Epithelial cells", unit: "/hpf", normalText: "Few" },
      { name: "Casts", normalText: "Nil" },
      { name: "Crystals", normalText: "Nil" },
    ],
  },
  {
    name: "Stool routine examination", sample: "STOOL", parameters: [
      { name: "Colour", normalText: "Brown" },
      { name: "Consistency", normalText: "Formed" },
      { name: "Occult blood", normalText: "Negative" },
      { name: "Ova and cysts", normalText: "Not seen" },
      { name: "Pus cells", unit: "/hpf", normalText: "0 – 2" },
    ],
  },
];
