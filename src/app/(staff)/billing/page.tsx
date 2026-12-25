import { CalendarClock, ChevronLeft, ChevronRight, Plus, Settings, Tags, TicketPercent } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { PageHeader } from "@/components/page-header";
import { DayControls } from "@/features/appointments/day-controls";
import { BillList } from "@/features/billing/bill-list";
import { Collection } from "@/features/billing/collection";
import { formatMoney } from "@/features/billing/money";
import { BILLS_SHOWN, billsOn, searchBills, unpaidBills, unpaidTotal } from "@/features/billing/queries";
import { isManager, PRICE_ROLES } from "@/features/billing/rules";
import { addDays, formatDay, isDay, today } from "@/lib/dates";
import { requireModule } from "@/lib/session";

export const metadata: Metadata = { title: "Billing" };

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

export default async function BillingPage({ searchParams }: Props) {
  const user = await requireModule("billing");
  const params = await searchParams;
  const now = today();
  const day = isDay(params.date) && params.date <= now ? params.date : now;
  const query = typeof params.find === "string" ? params.find.trim().slice(0, 100) : "";
  const showUnpaid = !query && params.show === "unpaid";
  const [bills, unpaid] = await Promise.all([
    query ? searchBills(user, query) : showUnpaid ? unpaidBills(user) : billsOn(user, day),
    unpaidTotal(user),
  ]);

  return (
    <>
      <PageHeader
        title="Billing"
        actions={
          <>
            {user.role === "ADMIN" && <Link href="/billing/settings" className="button-quiet"><Settings size={16} aria-hidden />Bill settings</Link>}
            <Link href="/billing/emi" className="button-quiet"><CalendarClock size={16} aria-hidden />Instalments</Link>
            {isManager(user.role) && <Link href="/billing/coupons" className="button-quiet"><TicketPercent size={16} aria-hidden />Coupons</Link>}
            {PRICE_ROLES.includes(user.role) && <Link href="/billing/prices" className="button-quiet"><Tags size={16} aria-hidden />Price list</Link>}
            <Link href="/billing/new" className="button"><Plus size={18} aria-hidden />New bill</Link>
          </>
        }
      >
        {formatDay(day, { weekday: "long", day: "numeric", month: "long", year: "numeric" })}
      </PageHeader>

      <Collection viewer={user} day={day} />

      <div className="mb-5 flex flex-wrap items-end justify-between gap-4">
        <div className="flex flex-wrap items-end gap-2">
          <DayControls path="/billing" date={day} maxDate={now} doctorId="" doctors={[]} />
          <Link href={`/billing?date=${addDays(day, -1)}`} className="button-quiet px-2.5" aria-label="Previous day"><ChevronLeft size={18} aria-hidden /></Link>
          <Link href="/billing" className="button-quiet">Today</Link>
          {day < now && <Link href={`/billing?date=${addDays(day, 1)}`} className="button-quiet px-2.5" aria-label="Next day"><ChevronRight size={18} aria-hidden /></Link>}
        </div>
        <form className="flex min-w-0 flex-1 basis-72 items-end gap-2 sm:max-w-md">
          <label className="label min-w-0 flex-1">
            Find a bill
            <input name="find" type="search" className="field" placeholder="Bill number, name or phone" defaultValue={query} />
          </label>
          <button type="submit" className="button-quiet">Find</button>
        </form>
      </div>

      <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-base font-semibold">
          {query ? `Bills matching "${query}"` : showUnpaid ? "Unpaid bills" : day === now ? "Bills made today" : `Bills made on ${formatDay(day)}`} ({bills.length === BILLS_SHOWN ? `latest ${BILLS_SHOWN}` : bills.length})
        </h2>
        {showUnpaid || query
          ? <Link href="/billing" className="link text-sm">Back to today</Link>
          : unpaid.count > 0 && <Link href="/billing?show=unpaid" className="link text-sm">{unpaid.count} unpaid, {formatMoney(unpaid.paise)} due</Link>}
      </div>
      {bills.length > 0
        ? <BillList bills={bills} />
        : <p className="card p-8 text-center text-muted">{query ? "No bill matches." : showUnpaid ? "Everything is paid." : "No bills on this day."}</p>}
    </>
  );
}
