"use client";

import { useActionState } from "react";
import { FormMessage } from "@/components/form-message";
import type { ComplaintStatus, ReferrerKind } from "@/generated/prisma/enums";
import {
  addCampaign, addComplaint, planCallBack, saveAutoSettings, saveReferrer, sendTestMessage, stopMessages, updateComplaint,
} from "./outreach-actions";
import { AREA_LABELS, AREAS, COMPLAINT_LABELS, REFERRER_KINDS, REFERRER_LABELS } from "./rules";

type Person = { id: string; name: string };
/** React clears a form after its action runs; keep what was typed instead. */
const keepValues = (event: React.FormEvent) => event.preventDefault();

export function CallBackButton({ patientId, purpose }: { patientId: string; purpose: "MISSED_VISIT" | "RECALL" }) {
  const [state, action, pending] = useActionState(planCallBack, undefined);
  if (state?.success) return <span className="text-sm text-brand-dark">{state.success}</span>;
  return (
    <form action={action}>
      <input type="hidden" name="patientId" value={patientId} />
      <input type="hidden" name="purpose" value={purpose} />
      <button type="submit" className="button-quiet button-small" disabled={pending}>Follow up later</button>
      {state?.error && <span className="ml-2 text-sm text-danger">{state.error}</span>}
    </form>
  );
}

export function StopButton({ patientId, what }: { patientId: string; what: "offers" | "all" }) {
  const [state, action, pending] = useActionState(stopMessages, undefined);
  return (
    <form action={action}>
      <input type="hidden" name="patientId" value={patientId} />
      <input type="hidden" name="what" value={what} />
      <button type="submit" className="h-9 px-1 text-sm text-muted underline-offset-4 hover:text-ink hover:underline" disabled={pending}>
        {what === "offers" ? "Replied STOP" : "Do not message again"}
      </button>
      {state?.error && <span className="ml-2 text-sm text-danger">{state.error}</span>}
    </form>
  );
}

export function ComplaintForm({ patient, staff }: { patient?: Person & { phone: string }; staff: Person[] }) {
  const [state, action, pending] = useActionState(addComplaint, undefined);
  const values: Record<string, string | undefined> = { name: patient?.name, phone: patient?.phone, ...state?.values };
  return (
    <form action={action} onReset={keepValues} className="space-y-5">
      {patient && <input type="hidden" name="patientId" value={patient.id} />}
      <div className="grid gap-4 sm:grid-cols-2">
        <label className="label">Name<input name="name" className="field" autoComplete="off" maxLength={100} defaultValue={values.name} required /></label>
        <label className="label">Phone<input name="phone" type="tel" className="field" autoComplete="off" defaultValue={values.phone} required /></label>
        <label className="label">
          About
          <select key={values.area} name="area" className="field" defaultValue={values.area ?? ""} required>
            <option value="" disabled>Choose</option>
            {AREAS.map((area) => <option key={area} value={area}>{AREA_LABELS[area]}</option>)}
          </select>
        </label>
        <label className="label">
          Who will look into it
          <select key={values.assignedToId} name="assignedToId" className="field" defaultValue={values.assignedToId ?? ""}>
            <option value="">Me</option>
            {staff.map((person) => <option key={person.id} value={person.id}>{person.name}</option>)}
          </select>
        </label>
        <label className="label sm:col-span-2">
          What happened
          <textarea name="details" rows={4} className="field" maxLength={2000} defaultValue={values.details} placeholder="Waited one hour after the appointment time and nobody told them why" required />
        </label>
      </div>
      <FormMessage error={state?.error} />
      <button type="submit" className="button" disabled={pending}>{pending ? "Saving…" : "Save complaint"}</button>
    </form>
  );
}

export function ComplaintStatusForm({ complaint, staff }: {
  complaint: { id: string; status: ComplaintStatus; assignedToId: string | null; resolution: string | null }; staff: Person[];
}) {
  const [state, action, pending] = useActionState(updateComplaint, undefined);
  const values = state?.values ?? { status: complaint.status, assignedToId: complaint.assignedToId ?? "", resolution: complaint.resolution ?? "" };
  return (
    <form action={action} onReset={keepValues} className="space-y-4">
      <input type="hidden" name="id" value={complaint.id} />
      <label className="label">
        Status
        <select key={values.status} name="status" className="field" defaultValue={values.status}>
          {(Object.keys(COMPLAINT_LABELS) as ComplaintStatus[]).map((status) => <option key={status} value={status}>{COMPLAINT_LABELS[status]}</option>)}
        </select>
      </label>
      <label className="label">
        Looked after by
        <select key={values.assignedToId} name="assignedToId" className="field" defaultValue={values.assignedToId}>
          <option value="">Nobody</option>
          {staff.map((person) => <option key={person.id} value={person.id}>{person.name}</option>)}
        </select>
      </label>
      <label className="label">
        How it was solved
        <textarea name="resolution" rows={3} className="field" maxLength={1000} defaultValue={values.resolution} placeholder="Needed when you choose Solved" />
      </label>
      <FormMessage error={state?.error} success={state?.success} />
      <button type="submit" className="button" disabled={pending}>{pending ? "Saving…" : "Save"}</button>
    </form>
  );
}

export function CampaignForm({ audience, people }: { audience: Record<string, string>; people: number }) {
  const [state, action, pending] = useActionState(addCampaign, undefined);
  return (
    <form action={action} onReset={keepValues} className="space-y-4">
      {Object.entries(audience).map(([key, value]) => <input key={key} type="hidden" name={key} value={value} />)}
      <label className="label">Campaign name<input name="name" className="field" autoComplete="off" maxLength={80} placeholder="Joint pain camp, January" defaultValue={state?.values?.name} required /></label>
      <label className="label">
        Message
        <textarea
          name="body" rows={5} className="field" maxLength={600} required defaultValue={state?.values?.body}
          placeholder="Dear {name}, {hospital} is holding a free joint pain check-up camp on Sunday, 10 January, 9 am to 1 pm. Call {phone} to book your place."
        />
      </label>
      <p className="text-sm text-muted">
        Can use <code className="text-ink">{"{name}"}</code>, <code className="text-ink">{"{hospital}"}</code> and <code className="text-ink">{"{phone}"}</code>.
        A line saying how to stop is added by itself. Do not promise a cure or advertise a medicine.
      </p>
      <FormMessage error={state?.error} />
      <button type="submit" className="button" disabled={pending || people === 0}>{pending ? "Saving…" : `Save campaign for ${people} ${people === 1 ? "person" : "people"}`}</button>
    </form>
  );
}

type Referrer = Person & { kind: ReferrerKind; phone: string | null; note: string | null; active: boolean };

export function ReferrerForm({ referrer }: { referrer?: Referrer }) {
  const [state, action, pending] = useActionState(saveReferrer, undefined);
  const values: Record<string, string | undefined> = state?.error
    ? state.values ?? {}
    : { name: referrer?.name, kind: referrer?.kind, phone: referrer?.phone ?? "", note: referrer?.note ?? "" };
  const active = state?.error ? state.values?.active === "on" : referrer?.active;
  return (
    // A new entry starts empty again once the last one is saved.
    <form key={referrer ? "edit" : state?.success} action={action} onReset={referrer || state?.error ? keepValues : undefined} className="space-y-4">
      {referrer && <input type="hidden" name="id" value={referrer.id} />}
      <div className="grid gap-4 sm:grid-cols-2">
        <label className="label">Name<input name="name" className="field" autoComplete="off" maxLength={100} defaultValue={values.name} required /></label>
        <label className="label">
          Kind
          <select key={values.kind} name="kind" className="field" defaultValue={values.kind ?? "DOCTOR"}>
            {REFERRER_KINDS.map((kind) => <option key={kind} value={kind}>{REFERRER_LABELS[kind]}</option>)}
          </select>
        </label>
        <label className="label">Phone (optional)<input name="phone" type="tel" className="field" autoComplete="off" defaultValue={values.phone} /></label>
        <label className="label">Note (optional)<input name="note" className="field" autoComplete="off" maxLength={300} defaultValue={values.note} /></label>
      </div>
      {referrer && (
        <label className="flex items-center gap-2.5 text-sm">
          <input type="checkbox" name="active" className="check" defaultChecked={active} />Show in the list when adding patients and enquiries
        </label>
      )}
      <FormMessage error={state?.error} success={state?.success} />
      <button type="submit" className={referrer ? "button-quiet" : "button"} disabled={pending}>{pending ? "Saving…" : referrer ? "Save" : "Add"}</button>
    </form>
  );
}

type AutoSettings = { autoReminders: boolean; autoReminderTemplate: string | null; autoFeedback: boolean; autoFeedbackTemplate: string | null };

export function AutoSettingsForm({ settings }: { settings: AutoSettings }) {
  const [state, action, pending] = useActionState(saveAutoSettings, undefined);
  const typed = state?.error ? state.values : undefined;
  const rows = [
    { on: "autoReminders", template: "autoReminderTemplate", label: "Appointment reminders", help: "The day before, from 10 am, unless staff already sent one.", placeholder: "appointment_reminder" },
    { on: "autoFeedback", template: "autoFeedbackTemplate", label: "Feedback requests", help: "The day after a finished visit, with the patient's own link.", placeholder: "visit_feedback" },
  ] as const;
  return (
    <form action={action} onReset={keepValues} className="space-y-5">
      {rows.map((row) => (
        <div key={row.on} className="space-y-3">
          <label className="flex items-start gap-2.5">
            <input type="checkbox" name={row.on} className="check mt-1" defaultChecked={typed ? typed[row.on] === "on" : settings[row.on]} />
            <span><span className="block font-medium">{row.label}</span><span className="block text-sm text-muted">{row.help}</span></span>
          </label>
          <label className="label">
            Template name in Wati
            <input name={row.template} className="field" autoComplete="off" maxLength={200} placeholder={row.placeholder} defaultValue={typed?.[row.template] ?? settings[row.template] ?? ""} />
          </label>
        </div>
      ))}
      <FormMessage error={state?.error} success={state?.success} />
      <button type="submit" className="button" disabled={pending}>{pending ? "Saving…" : "Save"}</button>
    </form>
  );
}

export function TestMessageForm() {
  const [state, action, pending] = useActionState(sendTestMessage, undefined);
  return (
    <form action={action} onReset={keepValues} className="space-y-3">
      <div className="flex flex-wrap items-end gap-2">
        <label className="label min-w-0 flex-1 basis-40">Your WhatsApp number<input name="phone" type="tel" className="field" autoComplete="off" defaultValue={state?.values?.phone} required /></label>
        <label className="label min-w-0 flex-1 basis-40">
          Message
          <select key={state?.values?.kind} name="kind" className="field" defaultValue={state?.values?.kind ?? "REMINDER"}>
            <option value="REMINDER">Appointment reminder</option>
            <option value="FEEDBACK">Feedback request</option>
          </select>
        </label>
        <button type="submit" className="button-quiet" disabled={pending}>{pending ? "Sending…" : "Send a test"}</button>
      </div>
      <FormMessage error={state?.error} success={state?.success} />
    </form>
  );
}
