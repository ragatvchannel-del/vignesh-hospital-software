import { ChevronLeft, ChevronRight, Download } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { PageHeader } from "@/components/page-header";
import { formatMonth, isMonth, monthOf, shiftMonth } from "@/features/attendance/rules";
import { PrintButton } from "@/features/consultation/print-button";
import { CrmNav } from "@/features/crm/parts";
import { dueCount } from "@/features/crm/queries";
import { crmReport } from "@/features/crm/reports";
import { today } from "@/lib/dates";
import { requireModule } from "@/lib/session";

export const metadata: Metadata = { title: "CRM report" };

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

const percent = (part: number, whole: number) => (whole ? `${Math.round((part / whole) * 100)}%` : "–");

/** A small table with one bar per row, for "how many, from where". */
function Table({ title, head, rows, empty }: { title: string; head: string[]; rows: { label: string; bar: number; cells: React.ReactNode[] }[]; empty: string }) {
  const largest = Math.max(1, ...rows.map((row) => row.bar));
  return (
    <section className="card break-inside-avoid overflow-hidden">
      <h2 className="px-5 pt-4 pb-3 font-medium">{title}</h2>
      {rows.length === 0 ? <p className="px-5 pb-5 text-sm text-muted">{empty}</p> : (
        <div className="overflow-x-auto">
          <table className="w-full text-sm tabular-nums">
            <thead className="border-y border-line bg-canvas text-muted">
              <tr>{head.map((label, index) => <th key={label} scope="col" className={`py-2 ${index ? "px-3 text-right last:pr-5" : "pr-3 pl-5 text-left"}`}>{label}</th>)}</tr>
            </thead>
            <tbody className="divide-y divide-line">
              {rows.map((row) => (
                <tr key={row.label}>
                  <th scope="row" className="py-2.5 pr-3 pl-5 text-left font-normal">
                    <span className="block break-words">{row.label}</span>
                    <span className="mt-1 block h-1 max-w-48 rounded-full bg-canvas" aria-hidden><span className="block h-full rounded-full bg-brand" style={{ width: `${(row.bar / largest) * 100}%` }} /></span>
                  </th>
                  {row.cells.map((cell, index) => <td key={index} className="px-3 py-2.5 text-right last:pr-5">{cell}</td>)}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

export default async function CrmReportPage({ searchParams }: Props) {
  const user = await requireModule("crm", ["ADMIN"]);
  const wanted = (await searchParams).month;
  const current = monthOf(today());
  const month = isMonth(wanted) && wanted <= current ? wanted : current;
  const [report, due] = await Promise.all([crmReport(month), dueCount()]);
  const seen = report.visits.came + report.visits.missed;
  const contacts = report.contacts.calls + report.contacts.whatsapp + report.contacts.sms;

  const tiles = [
    { value: report.total, label: "New enquiries" },
    { value: percent(report.converted, report.total), label: `Became patients (${report.converted})` },
    { value: percent(report.visits.missed, seen), label: `Missed appointments (${report.visits.missed} of ${seen})` },
    { value: report.rating.average?.toFixed(1) ?? "–", label: `Average rating of 5 (${report.rating.total} ${report.rating.total === 1 ? "answer" : "answers"})` },
    { value: report.complaints.opened, label: `Complaints received (${report.complaints.solved} solved)` },
    { value: contacts, label: `Calls and messages (${report.contacts.calls} calls, ${report.contacts.whatsapp} WhatsApp, ${report.contacts.sms} SMS)` },
  ];
  const sourceHead = ["", "Enquiries", "Patients", "Rate"];
  const sourceRows = (rows: typeof report.bySource) => rows.map((row) => ({ label: row.label, bar: row.total, cells: [row.total, row.converted, percent(row.converted, row.total)] }));

  return (
    <>
      <div className="print:hidden">
        <PageHeader title="CRM report" actions={<><a href={`/crm/reports/download?month=${month}`} className="button-quiet"><Download size={16} aria-hidden />Download enquiries</a><PrintButton label="Print report" /></>}>
          What brings patients in, and how well they are followed up
        </PageHeader>
        <CrmNav role={user.role} current="/crm/reports" due={due} />
      </div>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-xl font-semibold tracking-tight">{formatMonth(month)}</h2>
        <div className="flex gap-2 print:hidden">
          <Link href={`/crm/reports?month=${shiftMonth(month, -1)}`} className="button-quiet px-2.5" aria-label="Previous month"><ChevronLeft size={18} aria-hidden /></Link>
          {month < current && (
            <>
              <Link href={`/crm/reports?month=${shiftMonth(month, 1)}`} className="button-quiet px-2.5" aria-label="Next month"><ChevronRight size={18} aria-hidden /></Link>
              <Link href="/crm/reports" className="button-quiet">This month</Link>
            </>
          )}
        </div>
      </div>

      <dl className="mb-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {tiles.map(({ value, label }) => (
          <div key={label} className="card flex flex-col-reverse justify-end p-4">
            <dt className="text-sm text-muted">{label}</dt><dd className="text-2xl font-semibold tracking-tight tabular-nums">{value}</dd>
          </div>
        ))}
      </dl>

      <div className="grid items-start gap-6 xl:grid-cols-2">
        <Table title="Last 6 months" head={sourceHead} rows={report.trend.map((row) => ({ label: formatMonth(row.month), bar: row.total, cells: [row.total, row.converted, percent(row.converted, row.total)] }))} empty="" />
        <Table title="Where enquiries came from" head={sourceHead} rows={sourceRows(report.bySource)} empty="No enquiries this month." />
        <Table title="What they asked about" head={sourceHead} rows={sourceRows(report.byInterest)} empty="No enquiries this month." />
        <Table title="Who looked after them" head={sourceHead} rows={sourceRows(report.byStaff)} empty="No enquiries this month." />
        <Table title="Who referred them" head={sourceHead} rows={sourceRows(report.byReferrer)} empty="No referred enquiries this month." />
        <Table title="Why people were not interested" head={["", "People"]} rows={report.reasons.map((row) => ({ label: row.label, bar: row.count, cells: [row.count] }))} empty="Nobody was marked not interested." />
        <Table title="Follow-ups done" head={["", "Done", "On time", "Late"]} rows={report.followUps.map((row) => ({ label: row.name, bar: row.done, cells: [row.done, row.done - row.late, row.late] }))} empty="No follow-ups were done this month." />
      </div>
      <p className="mt-4 text-sm text-muted">Enquiries are counted in the month they were made, even when the person became a patient later.</p>
    </>
  );
}
