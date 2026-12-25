import { Plus } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { PageHeader } from "@/components/page-header";
import { formatPhone } from "@/features/patients/format";
import { CrmNav, DueText, EnquiryBadge } from "@/features/crm/parts";
import { dueCount, LIST_SHOWN, listEnquiries } from "@/features/crm/queries";
import { enquiryNumber, INTEREST_LABELS, SOURCE_LABELS, STATUS_LABELS, STATUSES } from "@/features/crm/rules";
import type { EnquiryStatus } from "@/generated/prisma/enums";
import { dbToDay, formatDay, toDay } from "@/lib/dates";
import { requireModule } from "@/lib/session";

export const metadata: Metadata = { title: "Enquiries" };

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };
type Tab = EnquiryStatus | "OPEN" | "all";
const TABS: Tab[] = ["OPEN", ...STATUSES, "all"];
const tabLabel = (tab: Tab) => (tab === "OPEN" ? "Open" : tab === "all" ? "All" : STATUS_LABELS[tab]);

export default async function EnquiriesPage({ searchParams }: Props) {
  const user = await requireModule("crm");
  const params = await searchParams;
  const query = typeof params.find === "string" ? params.find.trim().slice(0, 100) : "";
  const tab: Tab = TABS.find((option) => option === params.status) ?? "OPEN";
  const mine = params.mine === "yes";
  const [rows, due] = await Promise.all([
    listEnquiries({ status: tab === "all" ? undefined : tab, query, assignedToId: mine ? user.id : undefined }),
    dueCount(),
  ]);

  const link = (changes: Record<string, string | undefined>) => {
    const next = new URLSearchParams();
    const merged = { status: tab === "OPEN" ? undefined : tab, find: query || undefined, mine: mine ? "yes" : undefined, ...changes };
    for (const [key, value] of Object.entries(merged)) if (value) next.set(key, value);
    const text = next.toString();
    return text ? `/crm/enquiries?${text}` : "/crm/enquiries";
  };

  return (
    <>
      <PageHeader title="Enquiries" actions={<Link href="/crm/enquiries/new" className="button"><Plus size={18} aria-hidden />New enquiry</Link>}>
        People who asked about the hospital, until they become patients
      </PageHeader>
      <CrmNav role={user.role} current="/crm/enquiries" due={due} />

      <div className="mb-4 flex flex-wrap items-end justify-between gap-4">
        <div className="flex flex-wrap gap-1.5" role="group" aria-label="Status">
          {TABS.map((option) => (
            <Link
              key={option}
              href={link({ status: option === "OPEN" ? undefined : option })}
              aria-current={option === tab ? "page" : undefined}
              className={`rounded-full border px-3 py-1 text-sm ${option === tab ? "border-brand bg-brand-soft font-medium text-brand-dark" : "border-line bg-surface text-muted hover:text-ink"}`}
            >
              {tabLabel(option)}
            </Link>
          ))}
        </div>
        <form className="flex min-w-0 flex-1 flex-wrap items-end gap-2 sm:max-w-lg">
          {tab !== "OPEN" && <input type="hidden" name="status" value={tab} />}
          <label className="label min-w-0 flex-1">
            Find
            <input name="find" type="search" className="field" placeholder="Name, phone or EQ number" defaultValue={query} />
          </label>
          <label className="mb-2.5 flex items-center gap-2 text-sm">
            <input type="checkbox" name="mine" value="yes" className="check" defaultChecked={mine} />Mine only
          </label>
          <button type="submit" className="button-quiet">Find</button>
        </form>
      </div>

      <h2 className="mb-3 text-base font-semibold">
        {query ? `Matching "${query}"` : `${tabLabel(tab)} enquiries`}{mine && ", looked after by me"} ({rows.length === LIST_SHOWN ? `latest ${LIST_SHOWN}` : rows.length})
      </h2>
      {rows.length === 0 ? (
        <p className="card p-8 text-center text-muted">
          {query ? "No enquiry matches." : "No enquiries here."} <Link href="/crm/enquiries/new" className="link">Add an enquiry</Link>
        </p>
      ) : (
        <ul className="card divide-y divide-line">
          {rows.map((row) => {
            const next = row.followUps[0];
            return (
              <li key={row.id}>
                <Link
                  href={`/crm/enquiries/${row.id}`}
                  className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-1 px-4 py-3.5 hover:bg-canvas sm:px-5 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)_9rem_8rem_7rem]"
                >
                  <span className="min-w-0">
                    <span className="block font-medium break-words">{row.name}</span>
                    <span className="block text-sm text-muted">{enquiryNumber(row.number)} · {formatPhone(row.phone)}</span>
                  </span>
                  <span className="text-right lg:order-last"><EnquiryBadge status={row.status} /></span>
                  <span className="min-w-0 text-sm max-lg:col-span-2">
                    {INTEREST_LABELS[row.interest]}
                    <span className="text-muted"> · {SOURCE_LABELS[row.source]}</span>
                  </span>
                  <span className="text-sm max-lg:hidden">{next ? <DueText day={dbToDay(next.dueDate)} /> : <span className="text-muted">No follow-up</span>}</span>
                  <span className="text-sm text-muted max-lg:col-span-2">
                    {formatDay(toDay(row.createdAt))}
                    {row.assignedTo && <span className="lg:block"><span className="lg:hidden"> · </span>{row.assignedTo.name}</span>}
                    {next && <span className="lg:hidden"> · Next: <DueText day={dbToDay(next.dueDate)} /></span>}
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </>
  );
}
