"use client";

import { useActionState } from "react";
import { FormMessage } from "@/components/form-message";
import { cancelOnlineBooking, confirmUpiBooking, flagBookingProblem } from "./actions";

export function DeskBookingActions({ bookingId, upiReference, online }: { bookingId: string; upiReference: string | null; online: boolean }) {
  const [confirmState, confirmAction, confirmPending] = useActionState(confirmUpiBooking, undefined);
  const [problemState, problemAction, problemPending] = useActionState(flagBookingProblem, undefined);
  const [cancelState, cancelAction, cancelPending] = useActionState(cancelOnlineBooking, undefined);

  return (
    <div className="space-y-3">
      <form action={confirmAction} className="flex flex-wrap items-end gap-2">
        <input type="hidden" name="bookingId" value={bookingId} />
        <input type="hidden" name="reference" value={upiReference ?? ""} />
        <button type="submit" className="button button-small" disabled={confirmPending}>
          {confirmPending ? "Checking…" : online ? "Check Cashfree payment" : "Confirm payment & book"}
        </button>
      </form>
      <FormMessage error={confirmState?.error} success={confirmState?.success} />

      <details className="text-sm">
        <summary className="w-fit py-1 font-medium text-muted hover:text-ink">Problem or cancel</summary>
        <div className="mt-2 space-y-3 rounded-md border border-line bg-canvas p-3">
          <form action={problemAction} className="space-y-2">
            <input type="hidden" name="bookingId" value={bookingId} />
            <label className="label text-xs">
              Ask patient to check payment
              <input name="problem" className="field mt-1" placeholder="e.g. UTR not found in bank statement" required />
            </label>
            <button type="submit" className="button-quiet button-small" disabled={problemPending}>Send note to patient</button>
            <FormMessage error={problemState?.error} success={problemState?.success} />
          </form>
          <form action={cancelAction} className="space-y-2 border-t border-line pt-3">
            <input type="hidden" name="bookingId" value={bookingId} />
            <label className="label text-xs">
              Cancel booking
              <input name="reason" className="field mt-1" placeholder="Reason for cancelling" required />
            </label>
            <button type="submit" className="button-quiet button-small text-danger" disabled={cancelPending}>Cancel booking</button>
            <FormMessage error={cancelState?.error} success={cancelState?.success} />
          </form>
        </div>
      </details>
    </div>
  );
}
