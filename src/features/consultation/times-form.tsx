"use client";

import { useActionState, useEffect, useRef } from "react";
import { FormMessage } from "@/components/form-message";
import type { DaySession } from "@/generated/prisma/enums";
import { closeOnlineTime, openOnlineTimes, resetJoinLink } from "./times-actions";

export type CalendarDay = { day: string; number: string; month: string; label: string; open: boolean; onLeave: boolean };

const WEEK = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

/** Click dates, choose one time, save: patients can then book those dates only. */
export function OnlineTimesForm({ doctorId, blanks, days }: { doctorId: string; blanks: number; days: CalendarDay[] }) {
  const [state, action, pending] = useActionState(openOnlineTimes, undefined);
  const form = useRef<HTMLFormElement>(null);
  // Untick saved dates, so the next time chosen does not replace theirs by mistake.
  useEffect(() => {
    if (state?.success) form.current?.querySelectorAll<HTMLInputElement>("input[name=dates]").forEach((box) => { box.checked = false; });
  }, [state]);
  return (
    <form ref={form} action={action} onReset={(event) => event.preventDefault()} className="card space-y-6 p-5 sm:p-6">
      <input type="hidden" name="doctorId" value={doctorId} />
      <fieldset>
        <legend className="text-base font-semibold">1. Click the dates</legend>
        <div className="mt-3 grid grid-cols-7 gap-1 sm:gap-2">
          {WEEK.map((name) => <span key={name} aria-hidden className="text-center text-xs text-muted">{name}</span>)}
          {Array.from({ length: blanks }, (_, i) => <span key={i} aria-hidden />)}
          {days.map((d) => (
            <label
              key={d.day}
              className={`flex h-16 flex-col items-center justify-center rounded-lg border border-control text-sm has-checked:border-brand has-checked:bg-brand has-checked:text-white has-focus-visible:ring-2 has-focus-visible:ring-brand ${d.onLeave ? "cursor-not-allowed opacity-45" : "cursor-pointer hover:border-brand"}`}
            >
              <input type="checkbox" name="dates" value={d.day} disabled={d.onLeave} className="sr-only" aria-label={d.label} />
              <span className="flex flex-col items-center font-medium leading-tight sm:flex-row sm:items-baseline sm:gap-1">{d.number}<span className="text-xs font-normal">{d.month}</span></span>
              <span className="text-[11px] leading-tight">{d.onLeave ? "Leave" : d.open ? "Open" : <>&nbsp;</>}</span>
            </label>
          ))}
        </div>
      </fieldset>
      <fieldset>
        <legend className="text-base font-semibold">2. Choose the time</legend>
        <div className="mt-3 grid max-w-lg grid-cols-2 gap-4 sm:grid-cols-3">
          <label className="label">From<input type="time" name="start" className="field" defaultValue="17:00" required /></label>
          <label className="label">To<input type="time" name="end" className="field" defaultValue="20:00" required /></label>
          <label className="label">Patient limit<input type="number" name="maxPatients" min={1} max={500} className="field" defaultValue={10} required /></label>
        </div>
        <p className="mt-2 text-sm text-muted">
          A date can have two times: one starting before 1 pm and one after. Saving again on the same date replaces its time.
        </p>
      </fieldset>
      <FormMessage error={state?.error} success={state?.success} />
      <button type="submit" className="button" disabled={pending}>{pending ? "Saving…" : "Open these dates"}</button>
    </form>
  );
}

export function CloseTimeButton({ doctorId, date, session, label }: { doctorId: string; date: string; session: DaySession; label: string }) {
  const [state, action, pending] = useActionState(closeOnlineTime, undefined);
  return (
    <form action={action} className="text-right">
      <input type="hidden" name="doctorId" value={doctorId} />
      <input type="hidden" name="date" value={date} />
      <input type="hidden" name="session" value={session} />
      <button type="submit" className="py-2 text-sm font-medium text-danger" disabled={pending} aria-label={`Close ${label}`}>{pending ? "Closing…" : "Close"}</button>
      <FormMessage error={state?.error} />
    </form>
  );
}

export function ResetLinkButton({ appointmentId }: { appointmentId: string }) {
  const [state, action, pending] = useActionState(resetJoinLink, undefined);
  return (
    <form action={action} className="space-y-2">
      <input type="hidden" name="appointmentId" value={appointmentId} />
      <button type="submit" className="button-quiet button-small" disabled={pending}>{pending ? "Resetting…" : "Reset link for a new phone"}</button>
      <FormMessage error={state?.error} success={state?.success} />
    </form>
  );
}
