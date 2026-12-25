import { Plus } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { PageHeader } from "@/components/page-header";
import { CrmNav, pillStyle } from "@/features/crm/parts";
import { dueCount, LIST_SHOWN } from "@/features/crm/queries";
import { AREA_LABELS, COMPLAINT_LABELS, COMPLAINT_STYLES, complaintNumber } from "@/features/crm/rules";
import { formatDay, toDay } from "@/lib/dates";
import { db } from "@/lib/db";
import { requireModule } from "@/lib/session";

export const metadata: Metadata = { title: "Complaints" };

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

export default async function ComplaintsPage({ searchParams }: Props) {
  const user = await requireModule("crm");
  const params = await searchParams;
  const solved = params.show === "solved";
  const [rows, due] = await Promise.all([
    db.complaint.findMany({
      where: { status: solved ? "RESOLVED" : { not: "RESOLVED" } },
      select: { id: true, number: true, name: true, area: true, details: true, status: true, createdAt: true, assignedTo: { select: { name: true } } },
      // The longest wait first while open; the latest first once solved.
      orderBy: solved ? { resolvedAt: "desc" } : { createdAt: "asc" },
      take: LIST_SHOWN,
    }),
    dueCount(),
  ]);

  return (
    <>
      <PageHeader title="Complaints" actions={<Link href="/crm/complaints/new" className="button"><Plus size={18} aria-hidden />New complaint</Link>}>
        Each one stays here until someone solves it. A bad rating from a patient opens one by itself
      </PageHeader>
      <CrmNav role={user.role} current="/crm/complaints" due={due} />
      <div className="mb-4 flex gap-1.5" role="group" aria-label="Show">
        <Link href="/crm/complaints" aria-current={!solved ? "page" : undefined} className={pillStyle(!solved)}>To solve</Link>
        <Link href="/crm/complaints?show=solved" aria-current={solved ? "page" : undefined} className={pillStyle(solved)}>Solved</Link>
      </div>
      {rows.length === 0 ? <p className="card p-8 text-center text-muted">{solved ? "No solved complaints yet." : "No complaints to solve."}</p> : (
        <ul className="card divide-y divide-line">
          {rows.map((row) => (
            <li key={row.id}>
              <Link href={`/crm/complaints/${row.id}`} className="block px-4 py-3.5 hover:bg-canvas sm:px-5">
                <span className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
                  <span className="min-w-0 break-words"><span className="font-medium">{row.name}</span><span className="ml-2 text-sm text-muted">{complaintNumber(row.number)}, {AREA_LABELS[row.area]}</span></span>
                  <span className={`badge ${COMPLAINT_STYLES[row.status]}`}>{COMPLAINT_LABELS[row.status]}</span>
                </span>
                <span className="mt-0.5 line-clamp-2 text-sm break-words">{row.details}</span>
                <span className="mt-0.5 block text-sm text-muted">{formatDay(toDay(row.createdAt))} · {row.assignedTo?.name ?? "Nobody is looking after this"}</span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
