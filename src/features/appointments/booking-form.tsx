"use client";

import { useActionState, useState } from "react";
import { FormMessage } from "@/components/form-message";
import { formatMinutes } from "@/lib/dates";
import { bookAppointment } from "./actions";
import type { SessionOption } from "./queries";
import { SESSION_LABELS } from "./status";

type Props = { patientId: string; doctorId: string; date: string; isToday: boolean; sessions: SessionOption[]; canOnline: boolean };

export function BookingForm({ patientId, doctorId, date, isToday, sessions, canOnline }: Props) {
  const [state, action, pending] = useActionState(bookAppointment, undefined);
  const [online, setOnline] = useState(false);
  const firstFree = sessions.find((option) => option.booked < option.maxPatients)?.session;
  return (
    // React clears a form after its action runs; keep what was chosen instead.
    <form action={action} onReset={(event) => event.preventDefault()} className="space-y-5">
      <input type="hidden" name="patientId" value={patientId} />
      <input type="hidden" name="doctorId" value={doctorId} />
      <input type="hidden" name="date" value={date} />
      <fieldset>
        <legend className="label mb-1.5">Session</legend>
        <div className="grid gap-3 sm:grid-cols-2">
          {sessions.map(({ session, startMinute, endMinute, booked, maxPatients }) => {
            const full = booked >= maxPatients;
            return (
              <label
                key={session}
                className={`flex items-start gap-3 rounded-lg border border-control p-4 has-checked:border-brand has-checked:bg-brand-soft ${full ? "opacity-60" : "cursor-pointer"}`}
              >
                <input type="radio" name="session" value={session} defaultChecked={session === firstFree} disabled={full} className="check mt-1" required />
                <span>
                  <span className="block font-medium">{SESSION_LABELS[session]}</span>
                  <span className="block text-sm text-muted">{formatMinutes(startMinute)} to {formatMinutes(endMinute)}</span>
                  <span className="block text-sm">{full ? "Full" : `${maxPatients - booked} of ${maxPatients} places free`}</span>
                </span>
              </label>
            );
          })}
        </div>
      </fieldset>
      <label className="label">
        Reason for visit (optional)
        <input name="reason" className="field" autoComplete="off" maxLength={200} />
      </label>
      {canOnline && (
        <label className="flex items-start gap-3">
          <input type="checkbox" name="online" value="yes" className="check mt-1" checked={online} onChange={(e) => setOnline(e.target.checked)} />
          <span>
            Online consultation (video call)
            <span className="block text-sm text-muted">The patient gets a link to join from their phone.</span>
          </span>
        </label>
      )}
      {isToday && !online && (
        <label className="flex items-center gap-3">
          <input type="checkbox" name="arrived" value="yes" className="check" />
          The patient is here now
        </label>
      )}
      <FormMessage error={state?.error} />
      <button type="submit" className="button" disabled={pending || !firstFree}>{pending ? "Booking…" : "Book and give token"}</button>
    </form>
  );
}
