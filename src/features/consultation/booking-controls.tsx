"use client";

import { useActionState } from "react";
import { FormMessage } from "@/components/form-message";
import { SESSION_LABELS } from "@/features/appointments/status";
import type { SessionOption } from "@/features/appointments/queries";
import { formatMinutes } from "@/lib/dates";
import { confirmFreeBooking, createOnlineBooking, startGatewayPayment, submitUpiReference } from "./actions";

type BookingFormProps = {
  doctorId: string;
  date: string;
  sessions: SessionOption[];
  feeLabel: string;
};

export function PublicBookingForm({ doctorId, date, sessions, feeLabel }: BookingFormProps) {
  const [state, action, pending] = useActionState(createOnlineBooking, undefined);
  const firstFree = sessions.find((s) => s.booked < s.maxPatients)?.session;
  const values = state?.values ?? {};

  return (
    <form action={action} onReset={(event) => event.preventDefault()} className="space-y-5">
      <input type="hidden" name="doctorId" value={doctorId} />
      <input type="hidden" name="date" value={date} />

      <fieldset>
        <legend className="label mb-1.5">Choose session</legend>
        <div className="grid gap-3 sm:grid-cols-2">
          {sessions.map(({ session, startMinute, endMinute, booked, maxPatients }) => {
            const full = booked >= maxPatients;
            return (
              <label
                key={session}
                className={`flex items-start gap-3 rounded-md border border-control p-4 has-checked:border-brand has-checked:bg-brand-soft ${full ? "opacity-60" : "cursor-pointer"}`}
              >
                <input type="radio" name="session" value={session} defaultChecked={session === firstFree} disabled={full} className="check mt-1" required />
                <span>
                  <span className="block font-medium">{SESSION_LABELS[session]}</span>
                  <span className="block text-sm text-muted">{formatMinutes(startMinute)} to {formatMinutes(endMinute)}</span>
                  <span className="block text-sm">{full ? "Full" : `${maxPatients - booked} places free`}</span>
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
      </div>

      <label className="label">
        Reason for consultation (optional)
        <input name="reason" className="field" defaultValue={values.reason} maxLength={200} placeholder="e.g. Fever and cough for 2 days" />
      </label>

      <FormMessage error={state?.error} />

      <button type="submit" className="button w-full sm:w-auto" disabled={pending || !firstFree}>
        {pending ? "Saving booking…" : `Continue (${feeLabel})`}
      </button>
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

export function GatewayPayButton({ code, amountLabel }: { code: string; amountLabel: string }) {
  const [state, action, pending] = useActionState(startGatewayPayment, undefined);
  return (
    <form action={action} className="space-y-3">
      <input type="hidden" name="code" value={code} />
      <FormMessage error={state?.error} />
      <button type="submit" className="button w-full" disabled={pending}>
        {pending ? "Opening payment…" : `Pay ${amountLabel} online`}
      </button>
    </form>
  );
}

export function UpiReferenceForm({ code }: { code: string }) {
  const [state, action, pending] = useActionState(submitUpiReference, undefined);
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
