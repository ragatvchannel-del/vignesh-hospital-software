"use client";

import { LogIn, LogOut } from "lucide-react";
import { useActionState } from "react";
import { FormMessage } from "@/components/form-message";
import { WEEKDAYS } from "@/features/appointments/status";
import { minutesToInput } from "@/lib/dates";
import {
  addHoliday, assignShift, checkIn, checkOut, correctDay, decideLeave, requestLeave, saveShift, withdrawLeave,
} from "./actions";
import { LEAVE_LABELS, LEAVE_TYPES } from "./rules";

/** React clears a form after its action runs; keep what was typed instead. */
const keepValues = (event: React.FormEvent) => event.preventDefault();

export function CheckButtons({ checkedIn, checkedOut }: { checkedIn: boolean; checkedOut: boolean }) {
  const [inState, inAction, checkingIn] = useActionState(checkIn, undefined);
  const [outState, outAction, checkingOut] = useActionState(checkOut, undefined);
  const state = outState ?? inState;
  return (
    <div className="flex flex-col gap-3">
      {!checkedIn ? (
        <form action={inAction}>
          <button type="submit" className="button h-12 w-full px-6 text-base sm:w-auto" disabled={checkingIn}>
            <LogIn size={20} aria-hidden />{checkingIn ? "Checking in…" : "Check in now"}
          </button>
        </form>
      ) : !checkedOut ? (
        <form action={outAction}>
          <button type="submit" className="button h-12 w-full px-6 text-base sm:w-auto" disabled={checkingOut}>
            <LogOut size={20} aria-hidden />{checkingOut ? "Checking out…" : "Check out now"}
          </button>
        </form>
      ) : null}
      {/* The card itself says the new time, so only problems are shown here. */}
      <FormMessage error={state?.error} />
    </div>
  );
}

export function LeaveForm({ today }: { today: string }) {
  const [state, action, pending] = useActionState(requestLeave, undefined);
  const values = state?.error ? state.values : undefined;
  return (
    <form key={state?.success} action={action} className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <label className="label sm:col-span-2">
          Type
          <select key={values?.type} name="type" className="field" defaultValue={values?.type ?? "CASUAL"}>
            {LEAVE_TYPES.map((type) => <option key={type} value={type}>{LEAVE_LABELS[type]}</option>)}
          </select>
        </label>
        <label className="label">From<input type="date" name="from" className="field" defaultValue={values?.from ?? today} required /></label>
        <label className="label">To (last day)<input type="date" name="to" className="field" defaultValue={values?.to ?? today} required /></label>
      </div>
      <label className="label">Reason<input name="reason" className="field" autoComplete="off" maxLength={300} defaultValue={values?.reason} required /></label>
      <FormMessage error={state?.error} success={state?.success} />
      <button type="submit" className="button" disabled={pending}>{pending ? "Sending…" : "Ask for leave"}</button>
    </form>
  );
}

export function WithdrawButton({ id }: { id: string }) {
  const [state, action, pending] = useActionState(withdrawLeave, undefined);
  return (
    <form action={action} className="space-y-2">
      <input type="hidden" name="id" value={id} />
      <button type="submit" className="button-quiet button-small" disabled={pending}>Withdraw</button>
      {state?.error && <FormMessage error={state.error} />}
    </form>
  );
}

export function DecideForm({ id, name }: { id: string; name: string }) {
  const [state, action, pending] = useActionState(decideLeave, undefined);
  return (
    <form action={action} className="space-y-3">
      <input type="hidden" name="id" value={id} />
      <label className="label">Note (needed when not approving)<input name="note" className="field" autoComplete="off" maxLength={200} /></label>
      <div className="flex flex-wrap gap-2">
        <button type="submit" name="decision" value="APPROVED" className="button" disabled={pending} aria-label={`Approve ${name}'s leave`}>Approve</button>
        <button type="submit" name="decision" value="REJECTED" className="button-quiet text-danger" disabled={pending} aria-label={`Do not approve ${name}'s leave`}>Do not approve</button>
      </div>
      <FormMessage error={state?.error} success={state?.success} />
    </form>
  );
}

export function CorrectForm({ userId, date, checkIn, checkOut }: { userId: string; date: string; checkIn: string; checkOut: string }) {
  const [state, action, pending] = useActionState(correctDay, undefined);
  const values = state?.values;
  return (
    <form action={action} onReset={keepValues} className="space-y-3">
      <input type="hidden" name="userId" value={userId} />
      <input type="hidden" name="date" value={date} />
      <div className="grid grid-cols-2 gap-3">
        <label className="label">Check-in<input type="time" name="checkIn" className="field" defaultValue={values?.checkIn ?? checkIn} /></label>
        <label className="label">Check-out<input type="time" name="checkOut" className="field" defaultValue={values?.checkOut ?? checkOut} /></label>
      </div>
      <label className="label">Reason for the change<input name="note" className="field" autoComplete="off" maxLength={200} defaultValue={values?.note} required /></label>
      <p className="text-xs text-muted">Leave both times empty to mark the day absent.</p>
      <FormMessage error={state?.error} success={state?.success} />
      <button type="submit" className="button-quiet" disabled={pending}>{pending ? "Saving…" : "Save correction"}</button>
    </form>
  );
}

type Shift = { id: string; name: string; startMinute: number; endMinute: number; weekdays: number[]; graceMinutes: number; active: boolean };

export function ShiftForm({ shift }: { shift?: Shift }) {
  const [state, action, pending] = useActionState(saveShift, undefined);
  const weekdays = shift?.weekdays ?? [1, 2, 3, 4, 5, 6];
  return (
    <form action={action} onReset={shift ? keepValues : undefined} className="space-y-4">
      {shift && <input type="hidden" name="id" value={shift.id} />}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <label className="label">Name<input name="name" className="field" autoComplete="off" maxLength={40} placeholder="Day shift" defaultValue={shift?.name} required /></label>
        <label className="label">Starts<input type="time" name="start" className="field" defaultValue={minutesToInput(shift?.startMinute ?? 540)} required /></label>
        <label className="label">Ends<input type="time" name="end" className="field" defaultValue={minutesToInput(shift?.endMinute ?? 1080)} required /></label>
        <label className="label">Late after (minutes)<input type="number" min={0} max={120} name="graceMinutes" className="field" defaultValue={shift?.graceMinutes ?? 10} required /></label>
      </div>
      <fieldset>
        <legend className="label mb-1.5">Working days</legend>
        <div className="flex flex-wrap gap-2">
          {WEEKDAYS.map((label, index) => (
            <label key={label} className="flex h-10 cursor-pointer items-center gap-2 rounded-lg border border-control px-3 text-sm has-checked:border-brand has-checked:bg-brand-soft has-checked:font-medium">
              <input type="checkbox" name="weekdays" value={index} defaultChecked={weekdays.includes(index)} className="check" />{label}
            </label>
          ))}
        </div>
      </fieldset>
      {shift && (
        <label className="label max-w-xs">
          Status
          <select name="active" className="field" defaultValue={String(shift.active)}>
            <option value="true">In use</option>
            <option value="false">Not in use</option>
          </select>
        </label>
      )}
      <FormMessage error={state?.error} success={state?.success} />
      <button type="submit" className={shift ? "button-quiet" : "button"} disabled={pending}>{pending ? "Saving…" : shift ? "Save" : "Add shift"}</button>
    </form>
  );
}

export function AssignShiftForm({ userId, shiftId, shifts }: { userId: string; shiftId: string | null; shifts: { id: string; name: string }[] }) {
  const [state, action, pending] = useActionState(assignShift, undefined);
  return (
    <form action={action} className="flex flex-wrap items-center gap-2">
      <input type="hidden" name="userId" value={userId} />
      <select name="shiftId" aria-label="Shift" className="field mt-0 h-9 w-44" defaultValue={shiftId ?? ""}>
        <option value="">No shift</option>
        {shifts.map((shift) => <option key={shift.id} value={shift.id}>{shift.name}</option>)}
      </select>
      <button type="submit" className="button-quiet button-small" disabled={pending}>Save</button>
      {state?.error && <span className="text-sm text-danger">{state.error}</span>}
      {state?.success && !pending && <span className="text-sm text-brand-dark">{state.success}</span>}
    </form>
  );
}

export function HolidayForm() {
  const [state, action, pending] = useActionState(addHoliday, undefined);
  const values = state?.error ? state.values : undefined;
  return (
    <form key={state?.success} action={action} className="space-y-3">
      <div className="grid gap-3 sm:grid-cols-[10rem_minmax(0,1fr)_auto] sm:items-end">
        <label className="label">Date<input type="date" name="date" className="field" defaultValue={values?.date} required /></label>
        <label className="label">Holiday<input name="name" className="field" autoComplete="off" maxLength={60} placeholder="Pongal" defaultValue={values?.name} required /></label>
        <button type="submit" className="button-quiet" disabled={pending}>Add holiday</button>
      </div>
      <FormMessage error={state?.error} success={state?.success} />
    </form>
  );
}
