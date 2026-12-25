import type { Metadata } from "next";
import Link from "next/link";
import { PageHeader } from "@/components/page-header";
import { listCoupons } from "@/features/billing/coupon-check";
import { CouponBadge } from "@/features/billing/coupon-parts";
import { CouponForm } from "@/features/billing/coupon-forms";
import { departmentsText, offerText } from "@/features/billing/coupons";
import { formatMoney } from "@/features/billing/money";
import { MANAGER_ROLES } from "@/features/billing/rules";
import { formatPhone } from "@/features/patients/format";
import { dbToDay, formatDay, today } from "@/lib/dates";
import { requireModule } from "@/lib/session";

export const metadata: Metadata = { title: "Coupons" };

export default async function CouponsPage() {
  await requireModule("billing", MANAGER_ROLES);
  const coupons = await listCoupons();

  return (
    <>
      <PageHeader title="Coupons">
        Discount codes customers show at the counter. <Link href="/billing" className="link">Back to billing</Link>
      </PageHeader>

      <h2 className="mb-3 text-base font-semibold">All coupons ({coupons.length})</h2>
      {coupons.length === 0 ? (
        <p className="card mb-8 p-8 text-center text-muted">No coupons yet. Create the first one below.</p>
      ) : (
        <ul className="card mb-8 divide-y divide-line">
          {coupons.map((coupon) => (
            <li key={coupon.id}>
              <Link
                href={`/billing/coupons/${coupon.id}`}
                className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-1 px-4 py-3.5 hover:bg-canvas sm:px-5 lg:grid-cols-[minmax(0,1.2fr)_minmax(0,1.3fr)_10rem_9rem_7rem]"
              >
                <span className="min-w-0">
                  <span className="block font-semibold tracking-wide">{coupon.code}</span>
                  <span className="block text-sm break-words text-muted">{coupon.title}</span>
                </span>
                <span className="text-right lg:order-last"><CouponBadge status={coupon.status} /></span>
                <span className="min-w-0 text-sm max-lg:col-span-2">
                  {offerText(coupon)}
                  <span className="block text-muted">
                    {departmentsText(coupon.departments)}
                    {coupon.phone && ` · only ${formatPhone(coupon.phone)}`}
                  </span>
                </span>
                <span className="text-sm text-muted max-lg:col-span-2">
                  {formatDay(dbToDay(coupon.startsOn))} to {coupon.endsOn ? formatDay(dbToDay(coupon.endsOn)) : "no end"}
                </span>
                <span className="text-sm max-lg:col-span-2">
                  {coupon.uses}{coupon.maxUses !== null && ` of ${coupon.maxUses}`} used
                  {coupon.givenPaise > 0 && <span className="block text-muted">{formatMoney(coupon.givenPaise)} given</span>}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}

      <section className="card p-5 sm:p-6">
        <h2 className="mb-4 text-base font-semibold">Create a coupon</h2>
        <CouponForm today={today()} />
      </section>
    </>
  );
}
