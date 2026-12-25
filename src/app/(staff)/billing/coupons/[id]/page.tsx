import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { PageHeader } from "@/components/page-header";
import { BillList } from "@/features/billing/bill-list";
import { couponStatus, usesOf } from "@/features/billing/coupon-check";
import { CouponForm, ShareCoupon } from "@/features/billing/coupon-forms";
import { CouponBadge } from "@/features/billing/coupon-parts";
import { couponMessage, offerText } from "@/features/billing/coupons";
import { formatMoney } from "@/features/billing/money";
import { getSettings } from "@/features/billing/queries";
import { MANAGER_ROLES } from "@/features/billing/rules";
import { dbToDay, formatDay, today } from "@/lib/dates";
import { db } from "@/lib/db";
import { requireModule } from "@/lib/session";

export const metadata: Metadata = { title: "Coupon" };

type Props = {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

export default async function CouponPage({ params, searchParams }: Props) {
  await requireModule("billing", MANAGER_ROLES);
  const coupon = await db.coupon.findUnique({ where: { id: (await params).id }, include: { createdBy: { select: { name: true } } } });
  if (!coupon) notFound();
  const added = (await searchParams).added === "1";

  const [uses, given, bills, settings] = await Promise.all([
    usesOf(db, coupon.id),
    db.bill.aggregate({ where: { couponId: coupon.id, cancelledAt: null }, _sum: { discountPaise: true } }),
    db.bill.findMany({
      where: { couponId: coupon.id },
      select: {
        id: true, financialYear: true, serial: true, department: true, customerName: true, customerPhone: true,
        totalPaise: true, paidPaise: true, cancelledAt: true, createdAt: true,
      },
      orderBy: { createdAt: "desc" },
      take: 100,
    }),
    getSettings(),
  ]);
  const startsOn = dbToDay(coupon.startsOn);
  const endsOn = coupon.endsOn ? dbToDay(coupon.endsOn) : null;
  const message = couponMessage({ ...coupon, endsOn }, settings.name, formatDay);

  return (
    <>
      <PageHeader title={coupon.code}>
        {coupon.title}: {offerText(coupon)}. <Link href="/billing/coupons" className="link">All coupons</Link>
      </PageHeader>
      {added && <p className="mb-5 rounded-lg bg-brand-soft px-4 py-3 text-sm text-brand-dark">Coupon created. Share it with customers below.</p>}

      <div className="grid items-start gap-6 lg:grid-cols-[22rem_minmax(0,1fr)]">
        <div className="space-y-6">
          <section className="card space-y-4 p-5">
            <CouponBadge status={couponStatus(coupon, uses)} />
            <dl className="space-y-3">
              <div><dt className="text-sm text-muted">Used</dt><dd>{uses}{coupon.maxUses !== null && ` of ${coupon.maxUses}`} {uses === 1 ? "time" : "times"}</dd></div>
              <div><dt className="text-sm text-muted">Discount given</dt><dd>{formatMoney(given._sum.discountPaise ?? 0)}</dd></div>
              <div><dt className="text-sm text-muted">Valid</dt><dd>{formatDay(startsOn)} to {endsOn ? formatDay(endsOn) : "no end date"}</dd></div>
              <div><dt className="text-sm text-muted">Made by</dt><dd>{coupon.createdBy.name}</dd></div>
            </dl>
          </section>
          <section className="card space-y-3 p-5">
            <h2 className="text-base font-semibold">Share</h2>
            <ShareCoupon message={message} phone={coupon.phone} />
          </section>
        </div>
        <div className="min-w-0 space-y-6">
          <section className="card p-5 sm:p-6">
            <h2 className="mb-4 text-base font-semibold">Change coupon</h2>
            <CouponForm
              today={today()}
              used={uses > 0}
              coupon={{
                id: coupon.id, code: coupon.code, title: coupon.title, kind: coupon.kind, value: coupon.value,
                maxDiscountPaise: coupon.maxDiscountPaise, minBillPaise: coupon.minBillPaise, departments: coupon.departments,
                startsOn, endsOn, maxUses: coupon.maxUses, usesPerCustomer: coupon.usesPerCustomer, phone: coupon.phone, active: coupon.active,
              }}
            />
          </section>
        </div>
      </div>
      <section className="mt-6">
        <h2 className="mb-3 text-base font-semibold">Bills with this coupon ({bills.length})</h2>
        {bills.length === 0 ? <p className="card p-8 text-center text-muted">Not used yet.</p> : <BillList bills={bills} />}
      </section>
    </>
  );
}
