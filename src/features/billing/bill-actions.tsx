"use client";

import { Printer } from "lucide-react";
import { useActionState } from "react";
import { FormMessage } from "@/components/form-message";
import { addPayment, cancelBill } from "./actions";
import { formatMoney, moneyToInput } from "./money";
import { METHOD_LABELS, METHODS } from "./rules";

const methodOptions = METHODS.map((method) => <option key={method} value={method}>{METHOD_LABELS[method]}</option>);

export function PrintButton() {
  return <button type="button" className="button" onClick={() => window.print()}><Printer size={18} aria-hidden />Print</button>;
}

export function PaymentForm({ id, duePaise, suggestedPaise = duePaise }: { id: string; duePaise: number; suggestedPaise?: number }) {
  const [state, action, pending] = useActionState(addPayment, undefined);
  return (
    <form action={action} className="card space-y-4 p-5">
      <h2 className="text-base font-semibold">{formatMoney(duePaise)} due</h2>
      {suggestedPaise !== duePaise && <p className="-mt-2 text-sm text-muted">{formatMoney(suggestedPaise)} is the instalment to collect now. Any amount up to the full due can be taken.</p>}
      <input type="hidden" name="id" value={id} />
      <div className="grid grid-cols-2 gap-3">
        <label className="label">Amount (₹)<input key={`${duePaise}-${suggestedPaise}`} name="amount" inputMode="decimal" className="field" autoComplete="off" defaultValue={moneyToInput(suggestedPaise)} required /></label>
        <label className="label">Paid by<select name="method" className="field">{methodOptions}</select></label>
      </div>
      <label className="label">Payment reference (optional)<input name="reference" className="field" autoComplete="off" maxLength={60} /></label>
      <FormMessage error={state?.error} success={state?.success} />
      <button type="submit" className="button w-full" disabled={pending}>{pending ? "Saving…" : "Receive payment"}</button>
    </form>
  );
}

export function CancelBillForm({ id, paidPaise }: { id: string; paidPaise: number }) {
  const [state, action, pending] = useActionState(cancelBill, undefined);
  return (
    <details className="card p-5">
      <summary className="w-fit font-medium text-danger">Cancel this bill</summary>
      <form action={action} className="mt-4 space-y-4">
        <p className="text-sm text-muted">The bill stays on record, marked as cancelled. This cannot be undone.</p>
        <input type="hidden" name="id" value={id} />
        <label className="label">Reason<input name="reason" className="field" autoComplete="off" maxLength={200} required /></label>
        {paidPaise > 0 && (
          <label className="label">Return {formatMoney(paidPaise)} by<select name="method" className="field">{methodOptions}</select></label>
        )}
        <FormMessage error={state?.error} />
        <button type="submit" className="button-quiet text-danger" disabled={pending}>
          {paidPaise > 0 ? "Cancel bill and return money" : "Cancel bill"}
        </button>
      </form>
    </details>
  );
}
