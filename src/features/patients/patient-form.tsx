"use client";

import Link from "next/link";
import { useActionState } from "react";
import { FormMessage } from "@/components/form-message";
import { savePatient } from "./actions";
import { BLOOD_GROUPS, GENDER_LABELS, GENDERS } from "./format";

type Props = { id?: string; initial?: Record<string, string>; maxDate: string; enquiryId?: string; referrers: { id: string; name: string }[] };

export function PatientForm({ id, initial, maxDate, enquiryId, referrers }: Props) {
  const [state, action, pending] = useActionState(savePatient, undefined);
  const values = state?.values ?? initial ?? {};
  const duplicates = state?.duplicates;

  return (
    <form action={action} className="card space-y-8 p-5 sm:p-6">
      {id && <input type="hidden" name="id" value={id} />}
      {enquiryId && <input type="hidden" name="enquiryId" value={enquiryId} />}
      <FormMessage error={state?.error} />
      {duplicates && (
        <div role="alert" className="rounded-lg bg-wait-soft p-4 text-sm text-wait">
          <p className="font-medium">This phone number is already registered for:</p>
          <ul className="my-2 space-y-1">
            {duplicates.map((match) => (
              <li key={match.id}>
                <Link href={`/patients/${match.id}`} className="font-medium underline underline-offset-4">{match.label}</Link>
              </li>
            ))}
          </ul>
          <p>Open the existing patient, or register this person as a new patient if they only share the phone.</p>
          <button type="submit" name="confirmNew" value="yes" className="button-quiet mt-3 text-ink" disabled={pending}>
            Register as a new patient
          </button>
        </div>
      )}

      <fieldset className="grid gap-4 sm:grid-cols-2">
        <legend className="mb-4 text-base font-semibold">Patient</legend>
        <label className="label sm:col-span-2">
          Full name
          <input name="name" className="field" autoComplete="off" defaultValue={values.name} required />
        </label>
        <label className="label">
          Phone
          <input name="phone" type="tel" className="field" autoComplete="off" defaultValue={values.phone} required />
        </label>
        <label className="label">
          Second phone (optional)
          <input name="altPhone" type="tel" className="field" autoComplete="off" defaultValue={values.altPhone} />
        </label>
        <label className="label">
          Gender
          {/* Keys make selects pick up returned values after an error. */}
          <select key={values.gender} name="gender" className="field" defaultValue={values.gender ?? ""} required>
            <option value="" disabled>Choose</option>
            {GENDERS.map((gender) => <option key={gender} value={gender}>{GENDER_LABELS[gender]}</option>)}
          </select>
        </label>
        <div className="grid grid-cols-[3fr_2fr] gap-3">
          <label className="label">
            Date of birth
            <input name="dateOfBirth" type="date" max={maxDate} className="field" defaultValue={values.dateOfBirth} />
          </label>
          <label className="label">
            or age
            <input name="age" inputMode="numeric" className="field" autoComplete="off" defaultValue={values.age} />
          </label>
        </div>
        <label className="label sm:col-span-2">
          Address (optional)
          <textarea name="address" rows={2} className="field" defaultValue={values.address} />
        </label>
      </fieldset>

      <fieldset className="grid gap-4 sm:grid-cols-2">
        <legend className="mb-4 text-base font-semibold">Medical (optional)</legend>
        <label className="label">
          Blood group
          <select key={values.bloodGroup} name="bloodGroup" className="field" defaultValue={values.bloodGroup ?? ""}>
            <option value="">Not known</option>
            {BLOOD_GROUPS.map((group) => <option key={group}>{group}</option>)}
          </select>
        </label>
        <label className="label">
          Disease
          <input name="allergies" className="field" autoComplete="off" defaultValue={values.allergies} />
        </label>
        <label className="label sm:col-span-2">
          Front desk notes
          <textarea name="notes" rows={2} className="field" defaultValue={values.notes} />
        </label>
      </fieldset>

      <fieldset className="space-y-4">
        <legend className="mb-4 text-base font-semibold">Contact (optional)</legend>
        <label className="label">
          Referred by
          <select key={values.referrerId} name="referrerId" className="field" defaultValue={values.referrerId ?? ""}>
            <option value="">Nobody, or not known</option>
            {referrers.map((person) => <option key={person.id} value={person.id}>{person.name}</option>)}
          </select>
        </label>
        <label className="flex items-start gap-3">
          <input key={`o${values.offers}`} type="checkbox" name="offers" value="yes" className="check mt-1" defaultChecked={values.offers === "yes"} />
          <span>Agreed to get health camp and offer messages<span className="block text-sm text-muted">Tick only after asking the patient.</span></span>
        </label>
        <label className="flex items-start gap-3">
          <input key={`n${values.noMessages}`} type="checkbox" name="noMessages" value="yes" className="check mt-1" defaultChecked={values.noMessages === "yes"} />
          <span>Asked not to be messaged<span className="block text-sm text-muted">Stops reminders and all other WhatsApp and SMS from the CRM. You can still call.</span></span>
        </label>
      </fieldset>

      <button type="submit" className="button" disabled={pending}>
        {pending ? "Saving…" : id ? "Save changes" : "Register patient"}
      </button>
    </form>
  );
}
