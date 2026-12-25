import { csvResponse } from "@/lib/csv";
import { isMonth, monthOf } from "@/features/attendance/rules";
import { enquiriesOf } from "@/features/crm/reports";
import { enquiryNumber, INTEREST_LABELS, SOURCE_LABELS, STATUS_LABELS } from "@/features/crm/rules";
import { toDay, today } from "@/lib/dates";
import { requireModule } from "@/lib/session";

export async function GET(request: Request) {
  await requireModule("crm", ["ADMIN"]);
  const wanted = new URL(request.url).searchParams.get("month");
  const month = isMonth(wanted) && wanted <= monthOf(today()) ? wanted : monthOf(today());
  const rows = await enquiriesOf(month);
  return csvResponse(`enquiries-${month}.csv`, [
    ["Number", "Date", "Name", "Phone", "Came through", "Asked about", "Status", "Reason if not interested", "Looked after by", "Referred by"],
    ...rows.map((row) => [
      enquiryNumber(row.number), toDay(row.createdAt), row.name, row.phone, SOURCE_LABELS[row.source], INTEREST_LABELS[row.interest],
      STATUS_LABELS[row.status], row.lostReason ?? "", row.assignedTo?.name ?? "", row.referrer?.name ?? "",
    ]),
  ]);
}
