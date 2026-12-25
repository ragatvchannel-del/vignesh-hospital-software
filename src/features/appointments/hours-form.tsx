"use client";

import { useActionState } from "react";
import { FormMessage } from "@/components/form-message";
import type { DaySession } from "@/generated/prisma/enums";
import { addLeave, saveHours } from "./actions";
import { SESSION_LABELS, SESSIONS, WEEKDAYS } from "./status";

type Hours = { weekdays: number[]; start: string; end: string; maxPatients: number };
const DEFAULTS: Record<DaySession, Hours> = {
  MORNING: { weekdays: [], start: "09:00", end: "13:00", maxPatients: 30 },
  EVENING: { weekdays: [], start: "17:00", end: "20:00", maxPatients: 30 },
};

type Props = { doctorId: string; speciality: string; hours: Partial<Record<DaySession, Hours>> };

export function HoursForm({ doctorId, speciality, hours }: Props) {
  const [state, action, pending] = useActionState(saveHours, undefined);
  return (
    // React clears a form after its action runs; keep what was typed instead.
    <form action={action} onReset={(event) => event.preventDefault()} className="card space-y-7 p-5 sm:p-6">
      <input type="hidden" name="doctorId" value={doctorId} />
      <label className="label max-w-sm">
        Speciality (optional)
        <input name="speciality" className="field" autoComplete="off" maxLength={80} defaultValue={speciality} />
      </label>
      {SESSIONS.map((session) => {
        const current = hours[session] ?? DEFAULTS[session];
        return (
          <fieldset key={session}>
            <legend className="text-base font-semibold">{SESSION_LABELS[session]}</legend>
            <p className="mt-1 mb-3 text-sm text-muted">Leave every day unticked if the doctor does not work this session.</p>
            <div className="flex flex-wrap gap-2">
              {WEEKDAYS.map((name, index) => (
                <label
                  key={name}
                  className="flex h-10 cursor-pointer items-center gap-2 rounded-lg border border-control px-3 text-sm has-checked:border-brand has-checked:bg-brand-soft has-checked:font-medium"
                >
                  <input type="checkbox" name={`${session}.weekdays`} value={index} defaultChecked={current.weekdays.includes(index)} className="check" />
                  {name}
                </label>
              ))}
            </div>
            <div className="mt-4 grid max-w-lg grid-cols-2 gap-4 sm:grid-cols-3">
              <label className="label">Starts<input type="time" name={`${session}.start`} className="field" defaultValue={current.start} /></label>
              <label className="label">Ends<input type="time" name={`${session}.end`} className="field" defaultValue={current.end} /></label>
              <label className="label">Patient limit<input type="number" min={1} max={500} name={`${session}.maxPatients`} className="field" defaultValue={current.maxPatients} /></label>
            </div>
          </fieldset>
        );
      })}
      <FormMessage error={state?.error} success={state?.success} />
      <button type="submit" className="button" disabled={pending}>{pending ? "Saving…" : "Save hours"}</button>
    </form>
  );
}

export function LeaveForm({ doctorId, minDate }: { doctorId: string; minDate: string }) {
  const [state, action, pending] = useActionState(addLeave, undefined);
  return (
    <form action={action} className="space-y-4">
      <input type="hidden" name="doctorId" value={doctorId} />
      <label className="label">Date<input type="date" name="date" min={minDate} className="field" required /></label>
      <label className="label">Reason (optional)<input name="reason" className="field" autoComplete="off" maxLength={200} /></label>
      <button type="submit" className="button-quiet" disabled={pending}>Add leave</button>
      <FormMessage error={state?.error} success={state?.success} />
    </form>
  );
}
