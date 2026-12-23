"use client";

import { useActionState } from "react";
import { FormMessage } from "@/components/form-message";
import { METHOD_LABELS, METHODS } from "@/features/billing/rules";
import type { VisitFeeStatus } from "@/generated/prisma/enums";
import {
  checkVisitCashfree, confirmVisitUtr, rejectVisitPayment, visitPaidAtCounter, waiveVisitPayment,
} from "./visit-fee-actions";

type Props = {
  appointmentId: string;
  status: VisitFeeStatus;
  feeLabel: string;
  utr: string | null;
  hasOnlinePayment: boolean;
};

/** What the desk can do about the fee of an online visit that is not settled yet. */
export function VisitFeeDesk({ appointmentId, status, feeLabel, utr, hasOnlinePayment }: Props) {
  const [confirmState, confirmAction, confirmPending] = useActionState(confirmVisitUtr, undefined);
  const [rejectState, rejectAction, rejectPending] = useActionState(rejectVisitPayment, undefined);
  const [counterState, counterAction, counterPending] = useActionState(visitPaidAtCounter, undefined);
  const [waiveState, waiveAction, waivePending] = useActionState(waiveVisitPayment, undefined);
  const [cashfreeState, cashfreeAction, cashfreePending] = useActionState(checkVisitCashfree, undefined);
  const id = <input type="hidden" name="appointmentId" value={appointmentId} />;
  const keep = (event: React.FormEvent<HTMLFormElement>) => event.preventDefault();

  return (
    <div className="space-y-3">
      {status === "CHECKING" && (
        <div className="space-y-2 rounded-md border border-line p-3">
          <p className="text-sm">
            The patient says they paid {feeLabel} by UPI. Reference (UTR): <strong className="font-mono">{utr}</strong>.
            Check that the full {feeLabel} reached the hospital&apos;s account.
          </p>
          <form action={confirmAction}>
            {id}
            <button type="submit" className="button button-small" disabled={confirmPending}>
              {confirmPending ? "Confirming…" : "Payment received, let them join"}
            </button>
          </form>
          <FormMessage error={confirmState?.error} success={confirmState?.success} />
          <form action={rejectAction} onReset={keep} className="space-y-2 border-t border-line pt-2">
            {id}
            <label className="label text-xs">
              Not received? Tell the patient
              <input name="problem" className="field mt-1" placeholder="e.g. UTR not found in our account. Please check and pay again." required />
            </label>
            <button type="submit" className="button-quiet button-small" disabled={rejectPending}>Send note, ask to pay again</button>
            <FormMessage error={rejectState?.error} success={rejectState?.success} />
          </form>
        </div>
      )}

      {hasOnlinePayment && status === "UNPAID" && (
        <form action={cashfreeAction} className="space-y-2">
          {id}
          <button type="submit" className="button-quiet button-small" disabled={cashfreePending}>
            {cashfreePending ? "Checking…" : "Check Cashfree payment"}
          </button>
          <FormMessage error={cashfreeState?.error} success={cashfreeState?.success} />
        </form>
      )}

      <details className="text-sm">
        <summary className="w-fit py-1 font-medium text-muted hover:text-ink">Paid at the counter, or no fee</summary>
        <div className="mt-2 space-y-3 rounded-md border border-line bg-canvas p-3">
          <form action={counterAction} onReset={keep} className="space-y-2">
            {id}
            <div className="grid gap-2 sm:grid-cols-2">
              <label className="label text-xs">
                Paid {feeLabel} by
                <select name="method" className="field mt-1" defaultValue="CASH">
                  {METHODS.map((m) => <option key={m} value={m}>{METHOD_LABELS[m]}</option>)}
                </select>
              </label>
              <label className="label text-xs">
                Reference (optional)
                <input name="reference" className="field mt-1" maxLength={60} placeholder="e.g. card slip number" />
              </label>
            </div>
            <button type="submit" className="button-quiet button-small" disabled={counterPending}>
              {counterPending ? "Saving…" : "Record payment and bill"}
            </button>
            <FormMessage error={counterState?.error} success={counterState?.success} />
          </form>
          <form action={waiveAction} onReset={keep} className="space-y-2 border-t border-line pt-3">
            {id}
            <label className="label text-xs">
              No fee for this visit (reason)
              <input name="reason" className="field mt-1" maxLength={200} placeholder="e.g. Free review visit" />
            </label>
            <button type="submit" className="button-quiet button-small" disabled={waivePending}>
              {waivePending ? "Saving…" : "No fee, let them join"}
            </button>
            <FormMessage error={waiveState?.error} success={waiveState?.success} />
          </form>
        </div>
      </details>
    </div>
  );
}
