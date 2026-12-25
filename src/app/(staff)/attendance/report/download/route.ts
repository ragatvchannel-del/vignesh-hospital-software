import { ROLE_LABELS } from "@/config/roles";
import { monthRecords } from "@/features/attendance/queries";
import { isMonth, monthOf, REPORT_ROLES } from "@/features/attendance/rules";
import { csvResponse } from "@/lib/csv";
import { today } from "@/lib/dates";
import { requireModule } from "@/lib/session";

export async function GET(request: Request) {
  await requireModule("attendance", REPORT_ROLES);
  const wanted = new URL(request.url).searchParams.get("month");
  const month = isMonth(wanted) && wanted <= monthOf(today()) ? wanted : monthOf(today());
  const people = await monthRecords(month);
  return csvResponse(`attendance-${month}.csv`, [
    ["Name", "Role", "Shift", "Present", "Late", "On leave", "Absent", "Holidays", "Hours worked", "Days without check-out"],
    ...people.map((p) => [
      p.name, ROLE_LABELS[p.role], p.shift?.name ?? "", p.totals.present, p.totals.late, p.totals.leave,
      p.shift ? p.totals.absent : "", p.shift ? p.totals.holidays : "", (p.totals.minutes / 60).toFixed(2), p.totals.openDays,
    ]),
  ]);
}
