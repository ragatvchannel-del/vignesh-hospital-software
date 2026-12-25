"use client";

import { useActionState } from "react";
import { FormMessage } from "@/components/form-message";
import type { Department } from "@/generated/prisma/enums";
import { saveService, saveSettings } from "./actions";
import { formatRate, GST_RATES, moneyToInput } from "./money";
import { DEPARTMENT_LABELS } from "./rules";

type Item = { id: string; department: Department; name: string; pricePaise: number; gstRateBp: number; taxCode: string | null; active: boolean };

export function ServiceForm({ department, item }: { department: Department; item?: Item }) {
  const [state, action, pending] = useActionState(saveService, undefined);
  const initial: Record<string, string> = item
    ? { name: item.name, price: moneyToInput(item.pricePaise), gstRateBp: String(item.gstRateBp), taxCode: item.taxCode ?? "", active: String(item.active) }
    : {};
  const values = { ...initial, ...state?.values };
  return (
    <form action={action} className="space-y-4">
      {item && <input type="hidden" name="id" value={item.id} />}
      <input type="hidden" name="department" value={department} />
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-[minmax(0,2fr)_1fr_1fr_1fr_auto] xl:items-end">
        <label className="label">
          {item ? "Name" : `New ${DEPARTMENT_LABELS[department].toLowerCase()} item`}
          <input name="name" className="field" autoComplete="off" maxLength={120} defaultValue={values.name} required />
        </label>
        <label className="label">
          Price with GST (₹)
          <input name="price" inputMode="decimal" className="field" autoComplete="off" defaultValue={values.price} required />
        </label>
        <label className="label">
          GST rate
          <select key={values.gstRateBp} name="gstRateBp" className="field" defaultValue={values.gstRateBp ?? "0"}>
            {GST_RATES.map((rate) => <option key={rate} value={rate}>{rate === 0 ? "No GST" : formatRate(rate)}</option>)}
          </select>
        </label>
        {item ? (
          <label className="label">
            Status
            <select key={values.active} name="active" className="field" defaultValue={values.active}>
              <option value="true">In use</option>
              <option value="false">Not in use</option>
            </select>
          </label>
        ) : null}
        <label className={`label ${item ? "xl:col-start-1 xl:row-start-2" : ""}`}>
          HSN/SAC (optional)
          <input name="taxCode" inputMode="numeric" className="field" autoComplete="off" maxLength={8} defaultValue={values.taxCode} />
        </label>
        <button type="submit" className={item ? "button-quiet self-end" : "button self-end"} disabled={pending}>{item ? "Save" : "Add"}</button>
      </div>
      <FormMessage error={state?.error} success={state?.success} />
    </form>
  );
}

type Settings = { name: string; address: string | null; phone: string | null; email: string | null; gstEnabled: boolean; gstin: string | null; billFooter: string | null };

export function SettingsForm({ settings }: { settings: Settings }) {
  const [state, action, pending] = useActionState(saveSettings, undefined);
  return (
    // React clears a form after its action runs; keep what was typed instead.
    <form action={action} onReset={(event) => event.preventDefault()} className="card max-w-2xl space-y-5 p-5 sm:p-6">
      <label className="label">Hospital name<input name="name" className="field" maxLength={100} defaultValue={settings.name} required /></label>
      <label className="label">Address<textarea name="address" rows={3} className="field" maxLength={300} defaultValue={settings.address ?? ""} /></label>
      <label className="label">Phone<input name="phone" className="field" maxLength={50} defaultValue={settings.phone ?? ""} /></label>
      <label className="label">Email (optional)<input name="email" type="email" className="field" maxLength={100} defaultValue={settings.email ?? ""} placeholder="e.g. care@vigneshhospitals.com" /><span className="text-xs font-normal text-muted">New online bookings and UPI payments to check are emailed here.</span></label>
      <p className="-mt-3 text-sm text-muted">The address, phone and email also appear on the public Contact and policy pages.</p>
      <fieldset className="space-y-4 rounded-lg border border-line p-4">
        <legend className="px-1 font-medium">GST</legend>
        <label className="flex items-center gap-3">
          <input type="checkbox" name="gstEnabled" value="yes" className="check" defaultChecked={settings.gstEnabled} />
          Show GST on bills
        </label>
        <label className="label">GSTIN<input name="gstin" className="field uppercase" maxLength={15} defaultValue={settings.gstin ?? ""} /></label>
        <p className="text-sm text-muted">Turn this on only if the hospital is GST registered. Prices already include GST, so totals stay the same.</p>
      </fieldset>
      <label className="label">Line at the bottom of the bill (optional)<input name="billFooter" className="field" maxLength={200} defaultValue={settings.billFooter ?? ""} /></label>
      <FormMessage error={state?.error} success={state?.success} />
      <button type="submit" className="button" disabled={pending}>{pending ? "Saving…" : "Save"}</button>
    </form>
  );
}
