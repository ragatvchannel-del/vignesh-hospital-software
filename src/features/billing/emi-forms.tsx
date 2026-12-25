"use client";

import { CalendarClock } from "lucide-react";
import { useActionState, useState } from "react";
import { FormMessage } from "@/components/form-message";
import { formatDay } from "@/lib/dates";
import { cancelEmiPlan, createEmiPlan } from "./emi-actions";
import { buildSchedule, EMI_MONTHS, monthAfter, planProblem } from "./emi";
import { formatMoney, parseMoney } from "./money";
import { METHOD_LABELS, METHODS } from "./rules";

/** React clears a form after its action runs; keep what was typed instead. */
const keepValues = (event: React.FormEvent) => event.preventDefault();

/** Splits what is due on a bill into monthly instalments, with a live preview of every amount and date. */
export function EmiPlanForm({ billId, duePaise, phone, today }: { billId: string; duePaise: number; phone: string | null; today: string }) {
  const [state, action, pending] = useActionState(createEmiPlan, undefined);
  const start = { down: "", count: "6", firstDue: monthAfter(today), phone: phone ?? "", method: "CASH", reference: "", note: "", ...state?.values };
  const [down, setDown] = useState(start.down);
  const [count, setCount] = useState(Number(start.count));
  const [firstDue, setFirstDue] = useState(start.firstDue);

  const downPaise = down.trim() === "" ? 0 : parseMoney(down);
  const problem = downPaise === null
    ? "Enter the down payment such as 500 or 500.50, or leave it empty."
    : planProblem({ duePaise, downPaise, count, firstDue, today });
  const schedule = problem || downPaise === null ? [] : buildSchedule(duePaise - downPaise, count, firstDue);

  return (
    <details className="card p-5" open={Boolean(state?.error)}>
      <summary className="flex w-fit cursor-pointer items-center gap-2 font-medium">
        <CalendarClock size={18} aria-hidden />Pay in monthly instalments
      </summary>
      <form action={action} onReset={keepValues} className="mt-4 space-y-4">
        <p className="text-sm text-muted">
          Split the {formatMoney(duePaise)} due into equal monthly payments. No interest or extra charge is added.
        </p>
        <input type="hidden" name="billId" value={billId} />
        <div className="grid grid-cols-2 gap-3">
          <label className="label">
            Down payment now (₹)
            <input name="down" inputMode="decimal" className="field" autoComplete="off" value={down} onChange={(e) => setDown(e.target.value)} placeholder="0" />
          </label>
          <label className="label">
            Paid by
            <select name="method" className="field" defaultValue={start.method}>
              {METHODS.map((method) => <option key={method} value={method}>{METHOD_LABELS[method]}</option>)}
            </select>
          </label>
          <label className="label">
            Months
            <select name="count" className="field" value={count} onChange={(e) => setCount(Number(e.target.value))}>
              {EMI_MONTHS.map((months) => <option key={months} value={months}>{months} months</option>)}
            </select>
          </label>
          <label className="label">
            First due on
            <input type="date" name="firstDue" className="field" value={firstDue} min={today} onChange={(e) => setFirstDue(e.target.value)} required />
          </label>
        </div>
        <label className="label">
          Phone for reminders
          <input name="phone" inputMode="tel" className="field" autoComplete="off" maxLength={20} defaultValue={start.phone} />
        </label>
        <label className="label">
          Down payment reference (optional)
          <input name="reference" className="field" autoComplete="off" maxLength={60} defaultValue={start.reference} />
        </label>
        <label className="label">
          Note (optional)
          <input name="note" className="field" autoComplete="off" maxLength={200} defaultValue={start.note} placeholder="e.g. Agreed with the patient's son" />
        </label>

        {problem ? (
          <p className="rounded-lg bg-wait-soft px-3 py-2 text-sm text-wait">{problem}</p>
        ) : (
          <div className="rounded-lg border border-line">
            <p className="border-b border-line px-3 py-2 text-sm font-medium">
              {formatMoney(duePaise - (downPaise ?? 0))} in {count} instalments
            </p>
            <ol className="max-h-64 divide-y divide-line overflow-y-auto text-sm tabular-nums">
              {schedule.map((row) => (
                <li key={row.number} className="flex justify-between gap-3 px-3 py-1.5">
                  <span>{row.number}. {formatDay(row.dueOn)}</span>
                  <span>{formatMoney(row.amountPaise)}</span>
                </li>
              ))}
            </ol>
          </div>
        )}
        <FormMessage error={state?.error} />
        <button type="submit" className="button w-full" disabled={pending || Boolean(problem)}>
          {pending ? "Saving…" : downPaise ? `Take ${formatMoney(downPaise)} and start the plan` : "Start the plan"}
        </button>
      </form>
    </details>
  );
}

export function StopPlanForm({ planId }: { planId: string }) {
  const [state, action, pending] = useActionState(cancelEmiPlan, undefined);
  return (
    <details className="mt-4 border-t border-line pt-3">
      <summary className="w-fit cursor-pointer text-sm text-danger">Stop this plan</summary>
      <form action={action} onReset={keepValues} className="mt-3 space-y-3">
        <p className="text-sm text-muted">What has been paid stays paid. Anything left is simply due on the bill again, and a new plan can be made. UPI AutoPay, if on, stops too.</p>
        <input type="hidden" name="planId" value={planId} />
        <label className="label">Reason<input name="reason" className="field" autoComplete="off" maxLength={200} required /></label>
        <FormMessage error={state?.error} />
        <button type="submit" className="button-quiet text-danger" disabled={pending}>{pending ? "Stopping…" : "Stop plan"}</button>
      </form>
    </details>
  );
}
