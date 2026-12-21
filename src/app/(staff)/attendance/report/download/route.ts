import { ROLE_LABELS } from "@/config/roles";
import { monthRecords } from "@/features/attendance/queries";
import { isMonth, monthOf, REPORT_ROLES } from "@/features/attendance/rules";
import { today } from "@/lib/dates";
import { requireModule } from "@/lib/session";

/** Quotes a value for CSV, and stops a spreadsheet treating it as a formula. */
function cell(value: string | number) {
  let text = String(value);
  if (/^[=+\-@\t\r]/.test(text)) text = `'${text}`;
  return /[",\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

export async function GET(request: Request) {
  await requireModule("attendance", REPORT_ROLES);
  const wanted = new URL(request.url).searchParams.get("month");
  const month = isMonth(wanted) && wanted <= monthOf(today()) ? wanted : monthOf(today());
  const people = await monthRecords(month);
  const lines = [
    ["Name", "Role", "Shift", "Present", "Late", "On leave", "Absent", "Holidays", "Hours worked", "Days without check-out"],
    ...people.map((p) => [
      p.name, ROLE_LABELS[p.role], p.shift?.name ?? "", p.totals.present, p.totals.late, p.totals.leave,
      p.shift ? p.totals.absent : "", p.shift ? p.totals.holidays : "", (p.totals.minutes / 60).toFixed(2), p.totals.openDays,
    ]),
  ];
  // The byte-order mark makes Excel read names in Tamil and Hindi correctly.
  const csv = `\uFEFF${lines.map((line) => line.map(cell).join(",")).join("\r\n")}\r\n`;
  return new Response(csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="attendance-${month}.csv"`,
      "Cache-Control": "no-store",
    },
  });
}
