"use client";

import Link from "next/link";
import { useActionState } from "react";
import { FormMessage } from "@/components/form-message";
import type { EnquiryInterest, EnquirySource, EnquiryStatus, FollowUpPurpose } from "@/generated/prisma/enums";
import { addActivity, addFollowUp, closeFollowUp, linkPatient, saveEnquiry, saveTemplate, setEnquiryStatus } from "./actions";
import { INTEREST_LABELS, INTERESTS, LOST_REASONS, PURPOSE_LABELS, PURPOSES, SOURCE_LABELS, SOURCES, STATUS_LABELS, type TemplateKey } from "./rules";

type Person = { id: string; name: string };
/** React clears a form after its action runs; keep what was typed instead. */
const keepValues = (event: React.FormEvent) => event.preventDefault();

type Enquiry = {
  id: string; name: string; phone: string; source: EnquirySource; interest: EnquiryInterest; details: string | null;
  doctorId: string | null; assignedToId: string | null; referrerId: string | null;
};

export function EnquiryForm({ enquiry, doctors, staff, referrers, followUpDefault, minDate }: { enquiry?: Enquiry; doctors: Person[]; staff: Person[]; referrers: Person[]; followUpDefault?: string; minDate?: string }) {
  const [state, action, pending] = useActionState(saveEnquiry, undefined);
  const values: Record<string, string> = {
    source: "WALK_IN", interest: "CONSULTATION", followUpOn: followUpDefault ?? "",
    ...(enquiry && {
      name: enquiry.name, phone: enquiry.phone, source: enquiry.source, interest: enquiry.interest, details: enquiry.details ?? "",
      doctorId: enquiry.doctorId ?? "", assignedToId: enquiry.assignedToId ?? "", referrerId: enquiry.referrerId ?? "",
    }),
    ...state?.values,
  };
  return (
    <form action={action} onReset={keepValues} className="space-y-5">
      {enquiry && <input type="hidden" name="id" value={enquiry.id} />}
      {state?.matches && (
        <div role="alert" className="rounded-lg bg-wait-soft p-4 text-sm text-wait">
          <p className="font-medium">This phone number is already known:</p>
          <ul className="my-2 space-y-1">
            {state.matches.map((match) => (
              <li key={match.href}><Link href={match.href} className="font-medium underline underline-offset-4">{match.label}</Link></li>
            ))}
          </ul>
          <button type="submit" name="confirmNew" value="yes" className="button-quiet mt-1 text-ink" disabled={pending}>Save as a new enquiry anyway</button>
        </div>
      )}
      <div className="grid gap-4 sm:grid-cols-2">
        <label className="label">Name<input name="name" className="field" autoComplete="off" maxLength={100} defaultValue={values.name} required /></label>
        <label className="label">Phone<input name="phone" type="tel" className="field" autoComplete="off" defaultValue={values.phone} required /></label>
        <label className="label">
          Came through
          <select key={values.source} name="source" className="field" defaultValue={values.source}>
            {SOURCES.map((source) => <option key={source} value={source}>{SOURCE_LABELS[source]}</option>)}
          </select>
        </label>
        <label className="label">
          Asked about
          <select key={values.interest} name="interest" className="field" defaultValue={values.interest}>
            {INTERESTS.map((interest) => <option key={interest} value={interest}>{INTEREST_LABELS[interest]}</option>)}
          </select>
        </label>
        <label className="label">
          Doctor wanted (optional)
          <select key={values.doctorId} name="doctorId" className="field" defaultValue={values.doctorId ?? ""}>
            <option value="">Any doctor</option>
            {doctors.map((doctor) => <option key={doctor.id} value={doctor.id}>{doctor.name}</option>)}
          </select>
        </label>
        <label className="label">
          Looked after by
          <select key={values.assignedToId} name="assignedToId" className="field" defaultValue={values.assignedToId ?? ""}>
            <option value="">{enquiry ? "Nobody" : "Me"}</option>
            {staff.map((person) => <option key={person.id} value={person.id}>{person.name}</option>)}
          </select>
        </label>
        <label className={`label ${enquiry ? "sm:col-span-2" : ""}`}>
          Referred by (optional)
          <select key={values.referrerId} name="referrerId" className="field" defaultValue={values.referrerId ?? ""}>
            <option value="">Nobody, or not known</option>
            {referrers.map((person) => <option key={person.id} value={person.id}>{person.name}</option>)}
          </select>
        </label>
        <label className="label sm:col-span-2">
          What they said (optional)
          <textarea name="details" rows={3} className="field" maxLength={1000} defaultValue={values.details} placeholder="Knee pain for 2 months, wants to see an orthopaedic doctor on Saturday" />
        </label>
        {!enquiry && (
          <label className="label">
            Follow up on (optional)
            <input type="date" name="followUpOn" className="field" min={minDate} defaultValue={values.followUpOn} />
          </label>
        )}
      </div>
      <FormMessage error={state?.error} success={state?.success} />
      <button type="submit" className={enquiry ? "button-quiet" : "button"} disabled={pending}>{pending ? "Saving…" : enquiry ? "Save" : "Save enquiry"}</button>
    </form>
  );
}

export function StatusForm({ id, status }: { id: string; status: EnquiryStatus }) {
  const [state, action, pending] = useActionState(setEnquiryStatus, undefined);
  const choices: EnquiryStatus[] = ["CONTACTED", "INTERESTED"];
  return (
    <form action={action} className="space-y-3">
      <input type="hidden" name="id" value={id} />
      <div className="flex flex-wrap gap-2">
        {choices.filter((choice) => choice !== status).map((choice) => (
          <button key={choice} type="submit" name="status" value={choice} className="button-quiet button-small" disabled={pending}>
            Mark {STATUS_LABELS[choice].toLowerCase()}
          </button>
        ))}
      </div>
      {status !== "LOST" && (
        <details>
          <summary className="w-fit text-sm font-medium text-danger">Not interested</summary>
          <div className="mt-2 flex flex-wrap items-end gap-2">
            <label className="label min-w-0 flex-1">Reason<input name="lostReason" className="field" autoComplete="off" maxLength={200} placeholder="Went to another hospital" list="lost-reasons" /></label>
            <datalist id="lost-reasons">{LOST_REASONS.map((reason) => <option key={reason} value={reason} />)}</datalist>
            <button type="submit" name="status" value="LOST" className="button-quiet text-danger" disabled={pending}>Mark not interested</button>
          </div>
        </details>
      )}
      <FormMessage error={state?.error} success={state?.success} />
    </form>
  );
}

export function LinkPatientForm({ id, patients }: { id: string; patients: { id: string; label: string }[] }) {
  const [state, action, pending] = useActionState(linkPatient, undefined);
  return (
    <form action={action} className="space-y-2">
      <input type="hidden" name="id" value={id} />
      <div className="flex flex-wrap items-end gap-2">
        <label className="label min-w-0 flex-1">
          Or link a patient with this phone
          <select name="patientId" className="field">{patients.map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}</select>
        </label>
        <button type="submit" className="button-quiet" disabled={pending}>Link</button>
      </div>
      <FormMessage error={state?.error} />
    </form>
  );
}

export function ActivityForm({ enquiryId, patientId, complaintId }: { enquiryId?: string; patientId?: string; complaintId?: string }) {
  const [state, action, pending] = useActionState(addActivity, undefined);
  const values = state?.error ? state.values : undefined;
  return (
    <form key={state?.success} action={action} className="space-y-3">
      {enquiryId && <input type="hidden" name="enquiryId" value={enquiryId} />}
      {patientId && <input type="hidden" name="patientId" value={patientId} />}
      {complaintId && <input type="hidden" name="complaintId" value={complaintId} />}
      <label className="label">
        <span className="sr-only">What happened</span>
        <textarea name="text" rows={2} className="field mt-0" maxLength={1000} placeholder="Spoke to her; she will come on Saturday morning" defaultValue={values?.text} required />
      </label>
      <div className="flex flex-wrap items-center gap-2">
        <button type="submit" name="kind" value="CALL" className="button-quiet button-small" disabled={pending}>Add as a call</button>
        <button type="submit" name="kind" value="NOTE" className="button-quiet button-small" disabled={pending}>Add as a note</button>
        <FormMessage error={state?.error} />
      </div>
    </form>
  );
}

type FollowUpProps = {
  enquiryId?: string; patientId?: string; appointmentId?: string;
  staff: Person[]; minDate: string; defaultDate: string; defaultPurpose: FollowUpPurpose;
};

export function FollowUpForm({ enquiryId, patientId, appointmentId, staff, minDate, defaultDate, defaultPurpose }: FollowUpProps) {
  const [state, action, pending] = useActionState(addFollowUp, undefined);
  const values = state?.error ? state.values : undefined;
  return (
    <form key={state?.success} action={action} className="space-y-3">
      {enquiryId && <input type="hidden" name="enquiryId" value={enquiryId} />}
      {patientId && <input type="hidden" name="patientId" value={patientId} />}
      {appointmentId && <input type="hidden" name="appointmentId" value={appointmentId} />}
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="label">On<input type="date" name="dueDate" className="field" min={minDate} defaultValue={values?.dueDate ?? defaultDate} required /></label>
        <label className="label">
          For
          <select key={values?.purpose} name="purpose" className="field" defaultValue={values?.purpose ?? defaultPurpose}>
            {PURPOSES.filter((p) => (enquiryId ? true : p !== "ENQUIRY")).map((purpose) => <option key={purpose} value={purpose}>{PURPOSE_LABELS[purpose]}</option>)}
          </select>
        </label>
        <label className="label sm:col-span-2">Note (optional)<input name="note" className="field" autoComplete="off" maxLength={300} defaultValue={values?.note} /></label>
        <label className="label sm:col-span-2">
          Who will follow up
          <select name="assignedToId" className="field" defaultValue="">
            <option value="">Me</option>
            {staff.map((person) => <option key={person.id} value={person.id}>{person.name}</option>)}
          </select>
        </label>
      </div>
      <FormMessage error={state?.error} success={state?.success} />
      <button type="submit" className="button-quiet" disabled={pending}>{pending ? "Saving…" : "Plan follow-up"}</button>
    </form>
  );
}

export function CloseFollowUpForm({ id, minDate }: { id: string; minDate: string }) {
  const [state, action, pending] = useActionState(closeFollowUp, undefined);
  const values = state?.error ? state.values : undefined;
  return (
    <form action={action} onReset={keepValues} className="space-y-3">
      <input type="hidden" name="id" value={id} />
      <label className="label">Outcome<input name="outcome" className="field" autoComplete="off" maxLength={300} placeholder="Will come on Monday" defaultValue={values?.outcome} required /></label>
      <label className="label">Next follow-up (optional)<input type="date" name="next" className="field" min={minDate} defaultValue={values?.next} /></label>
      <div className="flex flex-wrap gap-2">
        <button type="submit" className="button button-small" disabled={pending}>Mark done</button>
        <button type="submit" name="cancel" value="yes" className="button-quiet button-small" disabled={pending}>Not needed</button>
      </div>
      <FormMessage error={state?.error} success={state?.success} />
    </form>
  );
}

export function TemplateForm({ templateKey, body, fields }: { templateKey: TemplateKey; body: string; fields: string[] }) {
  const [state, action, pending] = useActionState(saveTemplate, undefined);
  return (
    <form action={action} onReset={keepValues} className="space-y-3">
      <input type="hidden" name="key" value={templateKey} />
      <textarea name="body" rows={4} className="field" maxLength={600} defaultValue={body} aria-label="Message" required />
      <p className="text-sm text-muted">Can use: {fields.map((field) => <code key={field} className="mr-1.5 rounded bg-canvas px-1 py-0.5 text-xs text-ink">{`{${field}}`}</code>)}</p>
      <FormMessage error={state?.error} success={state?.success} />
      <button type="submit" className="button-quiet" disabled={pending}>{pending ? "Saving…" : "Save message"}</button>
    </form>
  );
}
