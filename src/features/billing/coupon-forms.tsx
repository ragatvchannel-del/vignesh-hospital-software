"use client";

import { MessageCircle } from "lucide-react";
import { useActionState, useState } from "react";
import { FormMessage } from "@/components/form-message";
import { CopyLink } from "@/features/consultation/copy-link";
import { tenDigits, whatsappLink } from "@/features/crm/rules";
import type { CouponKind, Department } from "@/generated/prisma/enums";
import { saveCoupon } from "./coupon-actions";
import { moneyToInput } from "./money";
import { DEPARTMENT_LABELS, DEPARTMENTS } from "./rules";

/** React clears a form after its action runs; keep what was typed instead. */
const keepValues = (event: React.FormEvent) => event.preventDefault();

type CouponValues = {
  id: string; code: string; title: string; kind: CouponKind; value: number; maxDiscountPaise: number | null; minBillPaise: number;
  departments: Department[]; startsOn: string; endsOn: string | null; maxUses: number | null; usesPerCustomer: number | null;
  phone: string | null; active: boolean;
};

export function CouponForm({ coupon, used = false, today }: { coupon?: CouponValues; used?: boolean; today: string }) {
  const [state, action, pending] = useActionState(saveCoupon, undefined);
  const start: Record<string, string> = coupon
    ? {
        code: coupon.code, title: coupon.title, kind: coupon.kind,
        value: coupon.kind === "PERCENT" ? String(coupon.value / 100) : moneyToInput(coupon.value),
        maxDiscount: coupon.maxDiscountPaise === null ? "" : moneyToInput(coupon.maxDiscountPaise),
        minBill: coupon.minBillPaise ? moneyToInput(coupon.minBillPaise) : "",
        departments: coupon.departments.join(","), startsOn: coupon.startsOn, endsOn: coupon.endsOn ?? "",
        maxUses: coupon.maxUses?.toString() ?? "", usesPerCustomer: coupon.usesPerCustomer?.toString() ?? "",
        phone: coupon.phone ?? "", active: String(coupon.active),
      }
    : { kind: "PERCENT", departments: "PHARMACY", startsOn: today, usesPerCustomer: "1" };
  const values = { ...start, ...state?.values };
  const [kind, setKind] = useState<CouponKind>(values.kind === "FLAT" ? "FLAT" : "PERCENT");
  const ticked = values.departments.split(",");

  return (
    <form action={action} onReset={keepValues} className="space-y-5">
      {coupon && <input type="hidden" name="id" value={coupon.id} />}
      {used && (
        <p className="rounded-md bg-wait-soft px-3 py-2 text-sm text-wait">
          This coupon has been used, so its code and discount stay as they are. You can still change the dates, limits and departments, or switch it off.
        </p>
      )}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <label className="label">
          Code
          <input name="code" className="field uppercase" autoComplete="off" maxLength={20} defaultValue={values.code} placeholder="e.g. DIWALI10" readOnly={used} required />
        </label>
        <label className="label sm:col-span-1 lg:col-span-3">
          Title
          <input name="title" className="field" autoComplete="off" maxLength={80} defaultValue={values.title} placeholder="e.g. Diwali offer on medicines" required />
        </label>
      </div>

      <fieldset className="space-y-3">
        <legend className="label mb-1.5">Discount</legend>
        <div className="flex flex-wrap gap-2">
          {(["PERCENT", "FLAT"] as const).map((option) => (
            <label key={option} className="flex h-10 cursor-pointer items-center rounded-md border border-control px-4 text-sm has-checked:border-brand has-checked:bg-brand-soft has-checked:font-medium has-disabled:cursor-not-allowed has-disabled:opacity-60">
              <input type="radio" name="kind" value={option} className="sr-only" checked={kind === option} disabled={used && kind !== option} onChange={() => setKind(option)} />
              {option === "PERCENT" ? "Percent off" : "Rupees off"}
            </label>
          ))}
          {used && <input type="hidden" name="kind" value={kind} />}
        </div>
        <div className="grid gap-4 sm:grid-cols-3">
          <label className="label">
            {kind === "PERCENT" ? "Percent off (%)" : "Amount off (₹)"}
            <input name="value" inputMode="decimal" className="field" autoComplete="off" defaultValue={values.value} readOnly={used} required />
          </label>
          {kind === "PERCENT" && (
            <label className="label">
              Most it takes off (₹, optional)
              <input name="maxDiscount" inputMode="decimal" className="field" autoComplete="off" defaultValue={values.maxDiscount} />
            </label>
          )}
          <label className="label">
            Minimum bill (₹, optional)
            <input name="minBill" inputMode="decimal" className="field" autoComplete="off" defaultValue={values.minBill} />
          </label>
        </div>
      </fieldset>

      <fieldset>
        <legend className="label mb-1.5">Works on bills for</legend>
        <div className="flex flex-wrap gap-x-5 gap-y-2">
          {DEPARTMENTS.map((department) => (
            <label key={department} className="flex items-center gap-2 text-sm">
              <input type="checkbox" name="departments" value={department} className="check" defaultChecked={ticked.includes(department)} />
              {DEPARTMENT_LABELS[department]}
            </label>
          ))}
        </div>
      </fieldset>

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        <label className="label">First day<input name="startsOn" type="date" className="field" defaultValue={values.startsOn} required /></label>
        <label className="label">Last day (optional)<input name="endsOn" type="date" className="field" defaultValue={values.endsOn} /></label>
        <label className="label">Total uses (optional)<input name="maxUses" inputMode="numeric" className="field" autoComplete="off" defaultValue={values.maxUses} placeholder="No limit" /></label>
        <label className="label">Uses per customer<input name="usesPerCustomer" inputMode="numeric" className="field" autoComplete="off" defaultValue={values.usesPerCustomer} placeholder="No limit" /></label>
        <label className="label">Only for phone (optional)<input name="phone" type="tel" className="field" autoComplete="off" maxLength={15} defaultValue={values.phone} placeholder="Everyone" /></label>
        {coupon && (
          <label className="label">
            Status
            <select key={values.active} name="active" className="field" defaultValue={values.active}>
              <option value="true">On</option>
              <option value="false">Switched off</option>
            </select>
          </label>
        )}
      </div>

      <FormMessage error={state?.error} success={state?.success} />
      <button type="submit" className="button" disabled={pending}>{pending ? "Saving…" : coupon ? "Save coupon" : "Create coupon"}</button>
    </form>
  );
}

/** Copy the offer, or send it to a customer on WhatsApp. */
export function ShareCoupon({ message, phone }: { message: string; phone: string | null }) {
  const [typed, setTyped] = useState(phone ?? "");
  const number = tenDigits(typed);
  return (
    <div className="space-y-3">
      <p className="rounded-md bg-canvas px-3 py-2 text-sm">{message}</p>
      <div className="flex flex-wrap items-end gap-2">
        <CopyLink url={message} label="Copy message" compact />
        {!phone && (
          <label className="label text-sm">
            Customer&apos;s phone
            <input type="tel" className="field h-9 w-40" value={typed} onChange={(e) => setTyped(e.target.value)} maxLength={15} />
          </label>
        )}
        {number ? (
          <a
            href={whatsappLink(number, message)}
            target="_blank"
            rel="noreferrer"
            className="button-quiet button-small border-[#25D366]/40 text-[#128C7E] hover:border-[#25D366]"
          >
            <MessageCircle size={15} aria-hidden />Send on WhatsApp
          </a>
        ) : (
          <span className="button-quiet button-small pointer-events-none opacity-50"><MessageCircle size={15} aria-hidden />Send on WhatsApp</span>
        )}
      </div>
    </div>
  );
}
