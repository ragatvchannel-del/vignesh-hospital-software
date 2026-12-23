"use client";

import { useActionState } from "react";
import { FormMessage } from "@/components/form-message";
import { findBooking } from "./find-actions";

/** React clears a form after its action runs; keep what was typed instead. */
const keepValues = (event: React.FormEvent) => event.preventDefault();

export function FindBookingForm() {
  const [state, action, pending] = useActionState(findBooking, undefined);
  return (
    <form action={action} onReset={keepValues} className="space-y-4">
      <label className="label">
        Mobile number you booked with
        <input name="phone" type="tel" inputMode="tel" className="field" autoComplete="tel" maxLength={15} placeholder="9876543210" defaultValue={state?.values?.phone} required />
      </label>
      <label className="label">
        Booking reference
        <input name="reference" className="field uppercase" autoComplete="off" maxLength={12} placeholder="OB-JWYH9Y" defaultValue={state?.values?.reference} required />
        <span className="text-xs font-normal text-muted">Shown on your booking page and in the WhatsApp message, starting with OB- or VC-.</span>
      </label>
      <FormMessage error={state?.error} />
      <button type="submit" className="button w-full" disabled={pending}>{pending ? "Finding…" : "Find my booking"}</button>
    </form>
  );
}
