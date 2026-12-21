"use client";

import { useActionState } from "react";
import { FormMessage } from "@/components/form-message";
import { formatMoney } from "@/features/billing/money";
import { addOpeningStock, adjustStock, saveItem, saveSupplier } from "./actions";
import { plural, UNIT_SUGGESTIONS } from "./rules";

/** React clears a form after its action runs; keep what was typed instead. */
const keepValues = (event: React.FormEvent) => event.preventDefault();

type Supplier = { id: string; name: string; phone: string | null; gstin: string | null; address: string | null; active: boolean };

export function SupplierForm({ supplier }: { supplier?: Supplier }) {
  const [state, action, pending] = useActionState(saveSupplier, undefined);
  const values: Record<string, string> = {
    ...(supplier && {
      name: supplier.name, phone: supplier.phone ?? "", gstin: supplier.gstin ?? "", address: supplier.address ?? "", active: String(supplier.active),
    }),
    ...state?.values,
  };
  return (
    <form action={action} onReset={supplier ? keepValues : undefined} className="space-y-4">
      {supplier && <input type="hidden" name="id" value={supplier.id} />}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <label className="label lg:col-span-2">Supplier name<input name="name" className="field" autoComplete="off" maxLength={120} defaultValue={values.name} required /></label>
        <label className="label">Phone (optional)<input name="phone" type="tel" className="field" autoComplete="off" maxLength={50} defaultValue={values.phone} /></label>
        <label className="label">GSTIN (optional)<input name="gstin" className="field uppercase" autoComplete="off" maxLength={15} defaultValue={values.gstin} /></label>
        <label className="label sm:col-span-2 lg:col-span-3">Address (optional)<input name="address" className="field" autoComplete="off" maxLength={300} defaultValue={values.address} /></label>
        {supplier && (
          <label className="label">
            Status
            <select key={values.active} name="active" className="field" defaultValue={values.active}>
              <option value="true">In use</option>
              <option value="false">Not in use</option>
            </select>
          </label>
        )}
      </div>
      <FormMessage error={state?.error} success={state?.success} />
      <button type="submit" className={supplier ? "button-quiet" : "button"} disabled={pending}>
        {pending ? "Saving…" : supplier ? "Save" : "Add supplier"}
      </button>
    </form>
  );
}

export type PriceOption = { id: string; name: string; pricePaise: number; linkedTo: string | null };
type Item = { id: string; name: string; unit: string; reorderLevel: number; serviceId: string | null; active: boolean };

export function ItemForm({ item, prices }: { item?: Item; prices: PriceOption[] }) {
  const [state, action, pending] = useActionState(saveItem, undefined);
  const values: Record<string, string> = {
    reorderLevel: "0",
    ...(item && { name: item.name, unit: item.unit, reorderLevel: String(item.reorderLevel), serviceId: item.serviceId ?? "", active: String(item.active) }),
    ...state?.values,
  };
  return (
    <form action={action} onReset={keepValues} className="space-y-4">
      {item && <input type="hidden" name="id" value={item.id} />}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <label className="label sm:col-span-2">
          Name, with strength
          <input name="name" className="field" autoComplete="off" maxLength={120} placeholder="Paracetamol 500 mg" defaultValue={values.name} required />
        </label>
        <label className="label">
          Counted in
          <input name="unit" list="stock-units" className="field" autoComplete="off" maxLength={30} placeholder="tablet" defaultValue={values.unit} required />
          <datalist id="stock-units">{UNIT_SUGGESTIONS.map((unit) => <option key={unit} value={unit} />)}</datalist>
        </label>
        <label className="label">
          Reorder at (units)
          <input name="reorderLevel" inputMode="numeric" className="field" autoComplete="off" defaultValue={values.reorderLevel} required />
        </label>
        <label className="label sm:col-span-2">
          Sold as (pharmacy price)
          <select key={values.serviceId} name="serviceId" className="field" defaultValue={values.serviceId ?? ""}>
            <option value="">Not sold, or not linked yet</option>
            {prices.map((price) => (
              <option key={price.id} value={price.id} disabled={Boolean(price.linkedTo) && price.linkedTo !== item?.id}>
                {price.name}, {formatMoney(price.pricePaise)}{price.linkedTo && price.linkedTo !== item?.id ? " (linked to another item)" : ""}
              </option>
            ))}
          </select>
        </label>
        {item && (
          <label className="label">
            Status
            <select key={values.active} name="active" className="field" defaultValue={values.active}>
              <option value="true">In use</option>
              <option value="false">Not in use</option>
            </select>
          </label>
        )}
      </div>
      <p className="text-sm text-muted">
        When linked, billing the price takes the same number of units out of stock, so the price should be for one unit.
      </p>
      <FormMessage error={state?.error} success={state?.success} />
      <button type="submit" className={item ? "button-quiet" : "button"} disabled={pending}>
        {pending ? "Saving…" : item ? "Save" : "Add item"}
      </button>
    </form>
  );
}

/** A month picker where supported; elsewhere people can type 05/2027. */
export function ExpiryInput({ name, value, onChange, defaultValue, label = "Expiry" }: {
  name?: string; value?: string; onChange?: (value: string) => void; defaultValue?: string; label?: string;
}) {
  return (
    <label className="label">
      {label}
      <input
        name={name}
        type="month"
        className="field"
        placeholder="MM/YYYY"
        autoComplete="off"
        required
        {...(onChange ? { value, onChange: (event) => onChange(event.target.value) } : { defaultValue })}
      />
    </label>
  );
}

export function OpeningStockForm({ itemId, unit }: { itemId: string; unit: string }) {
  const [state, action, pending] = useActionState(addOpeningStock, undefined);
  const values = state?.error ? state.values : undefined;
  return (
    <form key={state?.success} action={action} className="space-y-4">
      <input type="hidden" name="itemId" value={itemId} />
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="label">Batch number<input name="batchNumber" className="field uppercase" autoComplete="off" maxLength={40} defaultValue={values?.batchNumber} required /></label>
        <ExpiryInput name="expiry" defaultValue={values?.expiry} />
        <label className="label">Quantity ({plural(2, unit)})<input name="quantity" inputMode="numeric" className="field" autoComplete="off" defaultValue={values?.quantity} required /></label>
        <label className="label">Cost of one {unit} (₹)<input name="cost" inputMode="decimal" className="field" autoComplete="off" defaultValue={values?.cost} required /></label>
      </div>
      <FormMessage error={state?.error} success={state?.success} />
      <button type="submit" className="button-quiet" disabled={pending}>{pending ? "Adding…" : "Add opening stock"}</button>
    </form>
  );
}

type BatchChoice = { id: string; label: string };

export function AdjustForm({ batches, unit }: { batches: BatchChoice[]; unit: string }) {
  const [state, action, pending] = useActionState(adjustStock, undefined);
  const values = state?.error ? state.values : undefined;
  return (
    <form key={state?.success} action={action} className="space-y-4">
      <label className="label">
        Batch
        <select key={values?.batchId} name="batchId" className="field" defaultValue={values?.batchId} required>
          {batches.map((batch) => <option key={batch.id} value={batch.id}>{batch.label}</option>)}
        </select>
      </label>
      <div className="grid grid-cols-2 gap-3">
        <label className="label">
          Change
          <select key={values?.direction} name="direction" className="field" defaultValue={values?.direction ?? "remove"}>
            <option value="remove">Remove units</option>
            <option value="add">Add units</option>
          </select>
        </label>
        <label className="label">Quantity ({plural(2, unit)})<input name="quantity" inputMode="numeric" className="field" autoComplete="off" defaultValue={values?.quantity} required /></label>
      </div>
      <label className="label">
        Reason
        <input name="reason" list="adjust-reasons" className="field" autoComplete="off" maxLength={200} defaultValue={values?.reason} required />
        <datalist id="adjust-reasons">
          {["Expired, written off", "Damaged", "Returned to supplier", "Count correction"].map((reason) => <option key={reason} value={reason} />)}
        </datalist>
      </label>
      <FormMessage error={state?.error} success={state?.success} />
      <button type="submit" className="button-quiet" disabled={pending}>{pending ? "Saving…" : "Save change"}</button>
    </form>
  );
}
