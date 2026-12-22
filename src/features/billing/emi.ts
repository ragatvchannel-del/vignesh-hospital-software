// The hospital's own no-interest instalment plans. Shared by the form's preview
// and the server, so both always work out the same amounts and dates.
import { formatDay } from "@/lib/dates";
import { formatMoney } from "./money";

export const EMI_MONTHS = [2, 3, 4, 5, 6, 9, 12, 18, 24] as const;
/** No instalment is smaller than this. */
export const MIN_INSTALMENT_PAISE = 100_00;
/** The first instalment falls within this many days. */
export const FIRST_DUE_WITHIN_DAYS = 92;

/**
 * Splits an amount into equal whole-rupee instalments. Where it does not divide
 * evenly, the first ones are a rupee more, and any paise go on the last one, so
 * the instalments always add up to exactly the amount.
 */
export function splitAmount(paise: number, count: number) {
  const rupees = Math.floor(paise / 100);
  const base = Math.floor(rupees / count);
  const extra = rupees % count;
  const amounts = Array.from({ length: count }, (_, i) => (base + (i < extra ? 1 : 0)) * 100);
  amounts[count - 1] += paise % 100;
  return amounts;
}

const daysIn = (year: number, month: number) => new Date(Date.UTC(year, month + 1, 0)).getUTCDate();

/** The same day each month from the first due day; in short months, the month's last day. */
export function dueDays(firstDue: string, count: number) {
  const [year, month, day] = firstDue.split("-").map(Number);
  return Array.from({ length: count }, (_, i) => {
    const y = year + Math.floor((month - 1 + i) / 12);
    const m = (month - 1 + i) % 12;
    const d = Math.min(day, daysIn(y, m));
    return `${y}-${String(m + 1).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
  });
}

/** A month after a day, for the form's first due date. */
export const monthAfter = (day: string) => dueDays(day, 2)[1];

export function buildSchedule(financedPaise: number, count: number, firstDue: string) {
  const days = dueDays(firstDue, count);
  return splitAmount(financedPaise, count).map((amountPaise, i) => ({ number: i + 1, dueOn: days[i], amountPaise }));
}

/** Why a plan cannot be made with these numbers, or null when it can. */
export function planProblem(input: { duePaise: number; downPaise: number; count: number; firstDue: string; today: string }) {
  const { duePaise, downPaise, count, firstDue, today } = input;
  if (!(EMI_MONTHS as readonly number[]).includes(count)) return "Choose how many months.";
  if (downPaise > duePaise) return `The down payment is more than the ${formatMoney(duePaise)} due.`;
  const financed = duePaise - downPaise;
  if (financed <= 0) return "Nothing would be left to pay in instalments.";
  if (financed < count * MIN_INSTALMENT_PAISE) {
    return `Each instalment must be at least ${formatMoney(MIN_INSTALMENT_PAISE)}. Choose fewer months or a smaller down payment.`;
  }
  if (firstDue <= today) return "The first instalment must be due after today.";
  const last = new Date(`${today}T00:00:00Z`);
  last.setUTCDate(last.getUTCDate() + FIRST_DUE_WITHIN_DAYS);
  if (firstDue > last.toISOString().slice(0, 10)) return "The first instalment must be due within three months.";
  return null;
}

export type InstalmentState = "PAID" | "PART_PAID" | "OVERDUE" | "DUE_TODAY" | "UPCOMING";
export const INSTALMENT_LABELS: Record<InstalmentState, string> = {
  PAID: "Paid",
  PART_PAID: "Part paid",
  OVERDUE: "Overdue",
  DUE_TODAY: "Due today",
  UPCOMING: "Upcoming",
};

type Instalment = { number: number; dueOn: string; amountPaise: number };

/**
 * Money paid on the bill after the plan started pays the instalments in order,
 * oldest first. Nothing is stored per instalment, so it can never disagree
 * with the bill.
 */
export function planProgress(plan: { financedPaise: number; paidBeforePaise: number }, billPaidPaise: number, instalments: Instalment[], today: string) {
  let left = Math.min(Math.max(billPaidPaise - plan.paidBeforePaise, 0), plan.financedPaise);
  const paidSoFar = left;
  const rows = [...instalments].sort((a, b) => a.number - b.number).map((row) => {
    const paidPaise = Math.min(left, row.amountPaise);
    left -= paidPaise;
    const owing = row.amountPaise - paidPaise;
    const state: InstalmentState = owing === 0 ? "PAID"
      : row.dueOn < today ? "OVERDUE"
      : row.dueOn === today ? "DUE_TODAY"
      : paidPaise > 0 ? "PART_PAID" : "UPCOMING";
    return { ...row, paidPaise, owingPaise: owing, state };
  });
  const open = rows.filter((row) => row.owingPaise > 0);
  const overdue = open.filter((row) => row.dueOn < today);
  const dueNow = open.filter((row) => row.dueOn <= today);
  return {
    rows,
    paidPaise: paidSoFar,
    remainingPaise: plan.financedPaise - paidSoFar,
    paidCount: rows.length - open.length,
    complete: open.length === 0,
    next: open[0] ?? null,
    overduePaise: overdue.reduce((sum, row) => sum + row.owingPaise, 0),
    overdueCount: overdue.length,
    /** What to collect today: everything due up to today, else the next instalment. */
    suggestedPaise: dueNow.length ? dueNow.reduce((sum, row) => sum + row.owingPaise, 0) : open[0]?.owingPaise ?? 0,
  };
}
export type PlanProgress = ReturnType<typeof planProgress>;

export function reminderText(input: {
  hospital: string; customer: string; billNumber: string; progress: PlanProgress; count: number;
}) {
  const { hospital, customer, billNumber, progress, count } = input;
  const next = progress.next;
  if (!next) return `Dear ${customer}, thank you. All instalments for bill ${billNumber} at ${hospital} are paid.`;
  const lines = [`Dear ${customer},`];
  if (progress.overduePaise > 0) {
    lines.push(`${formatMoney(progress.overduePaise)} of your instalments for bill ${billNumber} at ${hospital} is overdue. Please pay it at the hospital counter.`);
  } else {
    lines.push(`Your instalment ${next.number} of ${count}, ${formatMoney(next.owingPaise)}, for bill ${billNumber} at ${hospital} is due on ${formatDay(next.dueOn)}.`);
  }
  lines.push(`Balance after this: ${formatMoney(progress.remainingPaise - (progress.overduePaise || next.owingPaise))}. No interest is charged.`, "Thank you.");
  return lines.join("\n");
}
