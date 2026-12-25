"use client";

import { useActionState } from "react";
import { FormMessage } from "@/components/form-message";
import type { AppointmentStatus } from "@/generated/prisma/enums";
import { cancelAppointment, moveAppointment, saveNotes } from "./actions";
import type { Step } from "./status";

type MoveProps = { id: string; status: AppointmentStatus; steps: Step[]; patientName: string; compact?: boolean };

export function MoveButtons({ id, status, steps, patientName, compact }: MoveProps) {
  const [state, action, pending] = useActionState(moveAppointment, undefined);
  return (
    <form action={action} className="space-y-2">
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="from" value={status} />
      <div className="flex flex-wrap gap-2">
        {steps.map((step, index) => (
          <button
            key={step.to}
            type="submit"
            name="to"
            value={step.to}
            disabled={pending}
            aria-label={`${step.label}: ${patientName}`}
            className={`${index === 0 && !compact ? "button" : "button-quiet"} ${compact ? "button-small" : ""}`}
          >
            {step.label}
          </button>
        ))}
      </div>
      {state?.error && <FormMessage error={state.error} />}
    </form>
  );
}

export function CancelForm({ id }: { id: string }) {
  const [state, action, pending] = useActionState(cancelAppointment, undefined);
  return (
    <details>
      <summary className="w-fit py-1 text-sm font-medium text-danger">Cancel this appointment</summary>
      <form action={action} className="mt-3 space-y-3">
        <input type="hidden" name="id" value={id} />
        <FormMessage error={state?.error} />
        <label className="label">
          Reason for cancelling
          <input name="reason" className="field" autoComplete="off" maxLength={200} required />
        </label>
        <button type="submit" className="button-quiet text-danger" disabled={pending}>Cancel appointment</button>
      </form>
    </details>
  );
}

export function NotesForm({ id, diagnosis, doctorNotes }: { id: string; diagnosis: string; doctorNotes: string }) {
  const [state, action, pending] = useActionState(saveNotes, undefined);
  const values = state?.values ?? { diagnosis, doctorNotes };
  return (
    <form action={action} className="card space-y-4 p-5">
      <h2 className="text-base font-semibold">Doctor&apos;s notes</h2>
      <p className="text-sm text-muted">Only doctors can see these.</p>
      <input type="hidden" name="id" value={id} />
      <FormMessage error={state?.error} success={state?.success} />
      <label className="label">
        Diagnosis
        <input name="diagnosis" className="field" autoComplete="off" defaultValue={values.diagnosis} />
      </label>
      <label className="label">
        Notes and advice
        <textarea name="doctorNotes" rows={7} className="field" defaultValue={values.doctorNotes} />
      </label>
      <button type="submit" className="button" disabled={pending}>{pending ? "Saving…" : "Save notes"}</button>
    </form>
  );
}
