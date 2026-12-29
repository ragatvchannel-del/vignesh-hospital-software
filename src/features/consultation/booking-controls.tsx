"use client";

import Link from "next/link";
import { useActionState, useEffect, useState } from "react";
import { FormMessage } from "@/components/form-message";
import { SESSION_LABELS } from "@/features/appointments/status";
import type { SessionOption } from "@/features/appointments/queries";
import { formatMinutes } from "@/lib/dates";
import { confirmFreeBooking, createOnlineBooking, startGatewayPayment, submitUpiReference } from "./actions";
import { sendVisitUtr, startVisitPayment } from "./visit-fee-actions";

type BookingFormProps = {
  doctorId: string;
  date: string;
  sessions: (SessionOption & { ended: boolean })[];
  feeLabel: string;
};

export function PublicBookingForm({ doctorId, date, sessions, feeLabel }: BookingFormProps) {
  const [state, action, pending] = useActionState(createOnlineBooking, undefined);
  const firstFree = sessions.find((s) => !s.ended && s.booked < s.maxPatients)?.session;
  const values = state?.values ?? {};

  return (
    <form action={action} onReset={(event) => event.preventDefault()} className="space-y-5">
      <input type="hidden" name="doctorId" value={doctorId} />
      <input type="hidden" name="date" value={date} />

      <fieldset>
        <legend className="label mb-1.5">Choose session</legend>
        <div className="grid gap-3 sm:grid-cols-2">
          {sessions.map(({ session, startMinute, endMinute, booked, maxPatients, ended }) => {
            const closed = ended || booked >= maxPatients;
            return (
              <label
                key={session}
                className={`flex items-start gap-3 rounded-lg border border-control p-4 has-checked:border-brand has-checked:bg-brand-soft ${closed ? "cursor-not-allowed bg-canvas opacity-55" : "cursor-pointer"}`}
              >
                <input type="radio" name="session" value={session} defaultChecked={session === firstFree} disabled={closed} className="check mt-1" required />
                <span>
                  <span className="block font-medium">{SESSION_LABELS[session]}</span>
                  <span className="block text-sm text-muted">{formatMinutes(startMinute)} to {formatMinutes(endMinute)}</span>
                  <span className="block text-sm">{ended ? "Time over" : closed ? "Full" : `${maxPatients - booked} ${maxPatients - booked === 1 ? "place" : "places"} free`}</span>
                </span>
              </label>
            );
          })}
        </div>
      </fieldset>

      <div className="grid gap-4 sm:grid-cols-2">
        <label className="label">
          Patient&apos;s full name
          <input name="name" className="field" autoComplete="name" defaultValue={values.name} maxLength={100} required />
        </label>
        <label className="label">
          Mobile number (10 digits)
          <input name="phone" type="tel" className="field" autoComplete="tel" defaultValue={values.phone} placeholder="9876543210" required />
        </label>
        <label className="label">
          Gender
          <select name="gender" className="field" defaultValue={values.gender ?? ""} required>
            <option value="" disabled>Choose</option>
            <option value="MALE">Male</option>
            <option value="FEMALE">Female</option>
            <option value="OTHER">Other</option>
          </select>
        </label>
        <label className="label">
          Age (years)
          <input name="age" type="number" min={0} max={120} className="field" defaultValue={values.age} required />
        </label>
        <label className="label sm:col-span-2">
          Email (optional)
          <input name="email" type="email" className="field" autoComplete="email" inputMode="email" defaultValue={values.email} maxLength={200} placeholder="you@example.com" />
          <span className="text-xs font-normal text-muted">We will email you the video call link once the booking is confirmed.</span>
        </label>
      </div>

      <label className="label">
        Reason for consultation (optional)
        <input name="reason" className="field" defaultValue={values.reason} maxLength={200} placeholder="e.g. Fever and cough for 2 days" />
      </label>

      <FormMessage error={state?.error} />

      <button type="submit" className="button w-full sm:w-auto" disabled={pending || !firstFree}>
        {pending ? "Saving booking…" : `Continue (${feeLabel})`}
      </button>
      <p className="text-xs text-muted">
        By continuing you agree to our <Link href="/terms" className="link">Terms</Link>,{" "}
        <Link href="/privacy" className="link">Privacy Policy</Link> and{" "}
        <Link href="/refund-policy" className="link">Refund &amp; Cancellation Policy</Link>. Not for emergencies: call 108.
      </p>
    </form>
  );
}

export function FreeConfirmButton({ code }: { code: string }) {
  const [state, action, pending] = useActionState(confirmFreeBooking, undefined);
  return (
    <form action={action} className="space-y-3">
      <input type="hidden" name="code" value={code} />
      <FormMessage error={state?.error} success={state?.success} />
      <button type="submit" className="button w-full" disabled={pending}>
        {pending ? "Confirming…" : "Confirm free consultation"}
      </button>
    </form>
  );
}

type CashfreeCheckout = { checkout: (options: { paymentSessionId: string; redirectTarget: "_self" }) => Promise<{ error?: { message?: string } }> };
declare global {
  interface Window { Cashfree?: (options: { mode: "sandbox" | "production" }) => CashfreeCheckout }
}

/** Cashfree's own script, loaded only when the patient chooses to pay online. */
function loadCashfree() {
  return new Promise<NonNullable<Window["Cashfree"]>>((resolve, reject) => {
    if (window.Cashfree) return resolve(window.Cashfree);
    const script = document.createElement("script");
    script.src = "https://sdk.cashfree.com/js/v3/cashfree.js";
    script.onload = () => (window.Cashfree ? resolve(window.Cashfree) : reject(new Error("not loaded")));
    script.onerror = () => reject(new Error("not loaded"));
    document.head.appendChild(script);
  });
}

/** forVisit: the fee on a video call link staff sent, rather than a booking. */
export function GatewayPayButton({ code, amountLabel, forVisit = false }: { code: string; amountLabel: string; forVisit?: boolean }) {
  const [state, action, pending] = useActionState(forVisit ? startVisitPayment : startGatewayPayment, undefined);
  const [problem, setProblem] = useState<string | null>(null);
  const [opening, setOpening] = useState(false);
  const session = state?.checkout;

  useEffect(() => {
    if (!session) return;
    let stopped = false;
    // Starting the checkout from an effect is how an external payment page is opened.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setOpening(true);
    loadCashfree()
      .then((Cashfree) => Cashfree({ mode: session.mode }).checkout({ paymentSessionId: session.paymentSessionId, redirectTarget: "_self" }))
      .then((result) => {
        if (!stopped && result?.error) setProblem(result.error.message ?? "The payment could not be started.");
      })
      .catch(() => !stopped && setProblem("The payment page could not be opened. Check your internet, or pay by UPI."))
      .finally(() => !stopped && setOpening(false));
    return () => { stopped = true; };
  }, [session]);

  const busy = pending || opening;
  return (
    <form action={(form) => { setProblem(null); action(form); }} className="space-y-3">
      <input type="hidden" name="code" value={code} />
      <FormMessage error={problem ?? state?.error} />
      <button type="submit" className="button w-full" disabled={busy}>
        {busy ? "Opening payment…" : `Pay ${amountLabel} online`}
      </button>
      <p className="text-center text-xs text-muted">UPI, cards and net banking, on Cashfree&apos;s secure page.</p>
    </form>
  );
}

export function UpiReferenceForm({ code, forVisit = false }: { code: string; forVisit?: boolean }) {
  const [state, action, pending] = useActionState(forVisit ? sendVisitUtr : submitUpiReference, undefined);
  return (
    <form action={action} className="space-y-3">
      <input type="hidden" name="code" value={code} />
      <label className="label">
        12-digit UPI reference (UTR) number
        <input
          name="upiReference"
          className="field"
          inputMode="numeric"
          pattern="\d{12}"
          maxLength={12}
          placeholder="e.g. 435612345678"
          required
        />
      </label>
      <FormMessage error={state?.error} success={state?.success} />
      <button type="submit" className="button w-full" disabled={pending}>
        {pending ? "Submitting…" : "I have paid — submit UTR"}
      </button>
    </form>
  );
}
