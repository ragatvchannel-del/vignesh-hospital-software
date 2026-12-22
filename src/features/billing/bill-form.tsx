"use client";

import { Plus, TicketPercent, Trash2, X } from "lucide-react";
import Link from "next/link";
import { startTransition, useActionState, useState } from "react";
import { FormMessage } from "@/components/form-message";
import type { Department, PaymentMethod } from "@/generated/prisma/enums";
import { createBill, type BillDraft } from "./actions";
import { checkCoupon } from "./coupon-actions";
import { couponDiscount, offerText, type CouponRule } from "./coupons";
import { calculateBill, formatMoney, moneyToInput, parseMoney } from "./money";
import { formatQuantity } from "@/features/stock/rules";
import { DEPARTMENT_LABELS, METHOD_LABELS, METHODS } from "./rules";

export type ServiceOption = {
  id: string; department: Department; name: string; pricePaise: number; gstRateBp: number;
  /** Present when the item is kept in stock. */
  stock: { unit: string; available: number } | null;
};
type Line = { key: number; serviceId: string | null; name: string; unitPricePaise: number; gstRateBp: number; quantity: string };

type Props = {
  requestKey: string;
  patientId: string | null;
  appointmentId: string | null;
  departments: Department[];
  services: ServiceOption[];
  gstEnabled: boolean;
  canManage: boolean;
  /** A lab order being billed: its tests start on the bill. */
  labOrderId?: string | null;
  initialLines?: { serviceId: string; name: string; unitPricePaise: number; gstRateBp: number }[];
};

const MATCHES_SHOWN = 8;

export function BillForm({ requestKey, patientId, appointmentId, departments, services, gstEnabled, canManage, labOrderId = null, initialLines = [] }: Props) {
  const [state, action, pending] = useActionState(createBill, undefined);
  const [department, setDepartment] = useState(departments[0]);
  const [customer, setCustomer] = useState({ name: "", phone: "" });
  const [lines, setLines] = useState<Line[]>(() => initialLines.map((line, index) => ({ ...line, quantity: "1", key: index + 1 })));
  const [search, setSearch] = useState("");
  const [custom, setCustom] = useState({ name: "", price: "" });
  const [discount, setDiscount] = useState({ amount: "", reason: "" });
  const [payment, setPayment] = useState<{ amount: string | null; method: PaymentMethod; reference: string }>({
    amount: null, method: "CASH", reference: "",
  });
  const [problem, setProblem] = useState<string>();
  const [coupon, setCoupon] = useState<CouponRule | null>(null);
  const [couponText, setCouponText] = useState("");
  const [couponError, setCouponError] = useState<string>();
  const [checking, setChecking] = useState(false);

  const inDepartment = services.filter((service) => service.department === department);
  const words = search.toLowerCase().split(/\s+/).filter(Boolean);
  const matches = inDepartment.filter((service) => words.every((word) => service.name.toLowerCase().includes(word)));

  const counted = lines.map((line) => ({ ...line, quantity: /^\d{1,5}$/.test(line.quantity) ? Number(line.quantity) : 0 }));
  const subtotalPaise = counted.reduce((sum, line) => sum + line.quantity * line.unitPricePaise, 0);
  const offer = coupon ? couponDiscount(coupon, subtotalPaise) : null;
  const discountPaise = offer ? offer.discountPaise : parseMoney(discount.amount || "0") ?? 0;
  const bill = calculateBill(counted, discountPaise, gstEnabled);
  // Until someone types an amount, assume the whole bill is paid now.
  const paidText = payment.amount ?? moneyToInput(Math.max(0, bill.totalPaise));
  const paidPaise = parseMoney(paidText || "0");

  function add(line: Omit<Line, "key" | "quantity">) {
    setLines((current) => {
      const same = line.serviceId && current.find((item) => item.serviceId === line.serviceId);
      if (same) {
        return current.map((item) => (item === same ? { ...item, quantity: String((Number(item.quantity) || 0) + 1) } : item));
      }
      return [...current, { ...line, quantity: "1", key: Math.max(0, ...current.map((item) => item.key)) + 1 }];
    });
    setSearch("");
  }
  const addService = ({ id, name, pricePaise, gstRateBp }: ServiceOption) =>
    add({ serviceId: id, name, unitPricePaise: pricePaise, gstRateBp });

  function addCustom() {
    const price = parseMoney(custom.price);
    if (custom.name.trim().length < 2 || price === null) return setProblem("Enter a name and price for the item.");
    setProblem(undefined);
    add({ serviceId: null, name: custom.name.trim(), unitPricePaise: price, gstRateBp: 0 });
    setCustom({ name: "", price: "" });
  }

  const stockOf = (serviceId: string | null) => services.find((service) => service.id === serviceId)?.stock ?? null;
  const shortLine = counted.find((line) => {
    const stock = stockOf(line.serviceId);
    return stock && line.quantity > stock.available;
  });

  async function applyCoupon() {
    if (!couponText.trim()) return setCouponError("Enter the coupon code.");
    setChecking(true);
    setCouponError(undefined);
    try {
      const result = await checkCoupon({ code: couponText, department, patientId, phone: customer.phone });
      if ("error" in result) setCouponError(result.error);
      else {
        setCoupon(result.rule);
        setDiscount({ amount: "", reason: "" });
        setCouponText("");
      }
    } catch {
      setCouponError("The coupon could not be checked. Try again.");
    } finally {
      setChecking(false);
    }
  }

  function save() {
    // The coupon note above already says what is missing.
    if (offer?.problem) return;
    if (shortLine) {
      const stock = stockOf(shortLine.serviceId)!;
      return setProblem(stock.available === 0 ? `${shortLine.name} is out of stock.` : `Only ${formatQuantity(stock.available, stock.unit)} of ${shortLine.name} in stock.`);
    }
    if (parseMoney(discount.amount || "0") === null) return setProblem("Enter the discount as an amount such as 50.");
    if (paidPaise === null) return setProblem("Enter the amount paid, or 0 if nothing is paid now.");
    if (counted.some((line) => line.quantity < 1)) return setProblem("Enter a quantity of at least 1 for every item.");
    setProblem(undefined);
    const draft: BillDraft = {
      requestKey, department, patientId, appointmentId, labOrderId,
      customerName: customer.name, customerPhone: customer.phone,
      lines: counted.map(({ serviceId, name, unitPricePaise, quantity }) => ({ serviceId, name, unitPricePaise, quantity })),
      discountPaise: coupon ? 0 : discountPaise, discountReason: coupon ? "" : discount.reason, couponCode: coupon?.code ?? "",
      expectedTotalPaise: bill.totalPaise,
      paidPaise, method: payment.method, reference: payment.reference,
    };
    const form = new FormData();
    form.set("draft", JSON.stringify(draft));
    startTransition(() => action(form));
  }

  return (
    <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_24rem]">
      <div className="card space-y-6 p-5 sm:p-6">
        {!patientId && (
          <div className="grid gap-4 sm:grid-cols-2">
            <label className="label">
              Customer name
              <input className="field" autoComplete="off" value={customer.name} onChange={(e) => setCustomer({ ...customer, name: e.target.value })} />
            </label>
            <label className="label">
              Phone (optional)
              <input type="tel" className="field" autoComplete="off" value={customer.phone} onChange={(e) => setCustomer({ ...customer, phone: e.target.value })} />
            </label>
          </div>
        )}

        {departments.length > 1 && (
          <fieldset>
            <legend className="label mb-1.5">Department</legend>
            <div className="flex flex-wrap gap-2">
              {departments.map((option) => (
                <label key={option} className="flex h-10 cursor-pointer items-center rounded-md border border-control px-4 text-sm has-checked:border-brand has-checked:bg-brand-soft has-checked:font-medium has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-brand">
                  <input
                    type="radio"
                    name="department"
                    className="sr-only"
                    checked={department === option}
                    onChange={() => { setDepartment(option); setLines([]); setSearch(""); setCoupon(null); setCouponError(undefined); }}
                  />
                  {DEPARTMENT_LABELS[option]}
                </label>
              ))}
            </div>
            {lines.length > 0 && <p className="mt-2 text-sm text-muted">Each bill is for one department. Changing it clears the items.</p>}
          </fieldset>
        )}

        <div>
          <label className="label">
            Add items
            <input
              type="search"
              className="field"
              placeholder={`Search ${DEPARTMENT_LABELS[department].toLowerCase()} prices`}
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              onKeyDown={(e) => {
                if (e.key !== "Enter") return;
                e.preventDefault();
                if (search && matches[0]) addService(matches[0]);
              }}
            />
          </label>
          {inDepartment.length === 0 ? (
            <p className="mt-3 text-sm text-muted">There are no {DEPARTMENT_LABELS[department].toLowerCase()} prices yet. Add them on the price list.</p>
          ) : matches.length === 0 ? (
            <p className="mt-3 text-sm text-muted">Nothing matches.</p>
          ) : (
            <div className="mt-3 flex flex-wrap gap-2">
              {matches.slice(0, MATCHES_SHOWN).map((service) => (
                <button key={service.id} type="button" onClick={() => addService(service)} className="button-quiet h-auto min-h-10 py-2 text-left whitespace-normal">
                  <Plus size={16} aria-hidden className="shrink-0 text-brand" />
                  <span>
                    {service.name} <span className="font-normal text-muted">{formatMoney(service.pricePaise)}</span>
                    {service.stock && (
                      <span className={`block text-xs font-normal ${service.stock.available === 0 ? "text-danger" : "text-muted"}`}>
                        {service.stock.available === 0 ? "Out of stock" : `${formatQuantity(service.stock.available, service.stock.unit)} in stock`}
                      </span>
                    )}
                  </span>
                </button>
              ))}
              {matches.length > MATCHES_SHOWN && <p className="self-center text-sm text-muted">and {matches.length - MATCHES_SHOWN} more, type to search</p>}
            </div>
          )}
        </div>

        {canManage && (
          <details>
            <summary className="w-fit text-sm font-medium text-brand">Add an item that is not on the price list</summary>
            <div className="mt-3 grid items-end gap-3 sm:grid-cols-[minmax(0,1fr)_9rem_auto]">
              <label className="label">Item<input className="field" autoComplete="off" maxLength={120} value={custom.name} onChange={(e) => setCustom({ ...custom, name: e.target.value })} /></label>
              <label className="label">Price (₹)<input className="field" inputMode="decimal" autoComplete="off" value={custom.price} onChange={(e) => setCustom({ ...custom, price: e.target.value })} /></label>
              <button type="button" className="button-quiet" onClick={addCustom}>Add</button>
            </div>
          </details>
        )}

        <ul className="divide-y divide-line border-y border-line">
          {lines.length === 0 && <li className="py-8 text-center text-muted">No items added yet.</li>}
          {lines.map((line, index) => (
            <li key={line.key} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-2 py-3 sm:grid-cols-[minmax(0,1fr)_5rem_7.5rem_2.5rem]">
              <div className="min-w-0">
                <p className="font-medium break-words">{line.name}</p>
                <p className="text-sm text-muted">{formatMoney(line.unitPricePaise)} each</p>
                {(() => {
                  const stock = stockOf(line.serviceId);
                  return stock && counted[index].quantity > stock.available
                    ? <p className="text-sm font-medium text-danger">Only {formatQuantity(stock.available, stock.unit)} in stock</p>
                    : null;
                })()}
              </div>
              <input
                aria-label={`Quantity of ${line.name}`}
                inputMode="numeric"
                className="field mt-0 w-20 text-center"
                value={line.quantity}
                onChange={(e) => setLines(lines.map((item) => (item.key === line.key ? { ...item, quantity: e.target.value } : item)))}
              />
              <p className="font-medium tabular-nums sm:text-right">{formatMoney(counted[index].quantity * line.unitPricePaise)}</p>
              <button
                type="button"
                aria-label={`Remove ${line.name}`}
                className="flex size-10 items-center justify-center justify-self-end rounded-md text-danger hover:bg-danger-soft"
                onClick={() => setLines(lines.filter((item) => item.key !== line.key))}
              >
                <Trash2 size={18} aria-hidden />
              </button>
            </li>
          ))}
        </ul>
      </div>

      <div className="card space-y-5 p-5 sm:p-6 xl:sticky xl:top-24">
        {coupon ? (
          <div className="space-y-2">
            <div className="flex items-start justify-between gap-3 rounded-md bg-brand-soft px-3 py-2.5 text-sm text-brand-dark">
              <p>
                <span className="flex items-center gap-1.5 font-semibold"><TicketPercent size={16} aria-hidden />{coupon.code}</span>
                <span className="block">{coupon.title}: {offerText(coupon)}</span>
              </p>
              <button type="button" className="-m-1 p-1 hover:text-danger" aria-label={`Remove coupon ${coupon.code}`} onClick={() => setCoupon(null)}>
                <X size={16} aria-hidden />
              </button>
            </div>
            {offer?.problem && <p className="rounded-md bg-wait-soft px-3 py-2 text-sm text-wait">{offer.problem}</p>}
          </div>
        ) : (
          <div className="space-y-2">
            <div className="flex items-end gap-2">
              <label className="label min-w-0 flex-1">
                Coupon code
                <input
                  className="field uppercase"
                  autoComplete="off"
                  maxLength={20}
                  value={couponText}
                  onChange={(e) => setCouponText(e.target.value)}
                  onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); applyCoupon(); } }}
                />
              </label>
              <button type="button" className="button-quiet" onClick={applyCoupon} disabled={checking}>{checking ? "Checking…" : "Apply"}</button>
            </div>
            {couponError && <p className="rounded-md bg-danger-soft px-3 py-2 text-sm text-danger">{couponError}</p>}
          </div>
        )}
        {canManage && !coupon && (
          <div className="grid grid-cols-[7rem_minmax(0,1fr)] gap-3">
            <label className="label">Discount (₹)<input className="field" inputMode="decimal" autoComplete="off" value={discount.amount} onChange={(e) => setDiscount({ ...discount, amount: e.target.value })} /></label>
            <label className="label">Reason<input className="field" autoComplete="off" maxLength={200} value={discount.reason} onChange={(e) => setDiscount({ ...discount, reason: e.target.value })} /></label>
          </div>
        )}
        <dl className="space-y-1.5 text-sm">
          {discountPaise > 0 && (
            <>
              <div className="flex justify-between"><dt className="text-muted">Subtotal</dt><dd className="tabular-nums">{formatMoney(bill.subtotalPaise)}</dd></div>
              <div className="flex justify-between"><dt className="text-muted">{coupon ? `Coupon ${coupon.code}` : "Discount"}</dt><dd className="tabular-nums">{formatMoney(-discountPaise)}</dd></div>
            </>
          )}
          {gstEnabled && <div className="flex justify-between"><dt className="text-muted">GST included</dt><dd className="tabular-nums">{formatMoney(bill.taxPaise)}</dd></div>}
          <div className="flex items-baseline justify-between pt-1">
            <dt className="text-base font-medium">Total</dt>
            <dd className="text-3xl font-semibold tracking-tight">{formatMoney(bill.totalPaise)}</dd>
          </div>
        </dl>

        <div className="grid grid-cols-2 gap-3">
          <label className="label">
            Paid now (₹)
            <input className="field" inputMode="decimal" autoComplete="off" value={paidText} onChange={(e) => setPayment({ ...payment, amount: e.target.value })} />
          </label>
          <label className="label">
            Paid by
            <select className="field" value={payment.method} onChange={(e) => setPayment({ ...payment, method: e.target.value as PaymentMethod })}>
              {METHODS.map((method) => <option key={method} value={method}>{METHOD_LABELS[method]}</option>)}
            </select>
          </label>
          {payment.method !== "CASH" && (
            <label className="label col-span-2">
              Payment reference (optional)
              <input className="field" autoComplete="off" maxLength={60} value={payment.reference} onChange={(e) => setPayment({ ...payment, reference: e.target.value })} />
            </label>
          )}
        </div>
        {paidPaise !== null && paidPaise < bill.totalPaise && (
          <p className="rounded-md bg-wait-soft px-3 py-2 text-sm text-wait">{formatMoney(bill.totalPaise - paidPaise)} will stay due.</p>
        )}
        <FormMessage error={problem ?? state?.error} />
        {state?.savedBillId && <Link href={`/billing/${state.savedBillId}`} className="link text-sm">Open the saved bill</Link>}
        <button type="button" onClick={save} className="button w-full" disabled={pending || lines.length === 0}>
          {pending ? "Saving…" : "Save bill"}
        </button>
      </div>
    </div>
  );
}
