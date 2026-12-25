"use client";

import { CircleCheck } from "lucide-react";
import Link from "next/link";
import { useActionState } from "react";
import { FormMessage } from "@/components/form-message";
import { sendEnquiry, sendFeedback } from "./public-actions";
import { INTEREST_LABELS, INTERESTS, RATING_LABELS } from "./rules";

/** React clears a form after its action runs; keep what was typed instead. */
const keepValues = (event: React.FormEvent) => event.preventDefault();

function Done({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div role="status" className="py-4 text-center">
      <CircleCheck size={40} className="mx-auto text-brand" aria-hidden />
      <h2 className="mt-3 text-lg font-semibold">{title}</h2>
      <p className="mt-1 text-muted">{children}</p>
    </div>
  );
}

export function PublicEnquiryForm() {
  const [state, action, pending] = useActionState(sendEnquiry, undefined);
  if (state?.done) return <Done title="Thank you">We have your enquiry. Our staff will call you.</Done>;
  const values = state?.values;
  return (
    <form action={action} onReset={keepValues} className="space-y-4">
      <label className="label">Your name<input name="name" className="field" autoComplete="name" maxLength={100} defaultValue={values?.name} required /></label>
      <label className="label">Mobile number<input name="phone" type="tel" inputMode="tel" className="field" autoComplete="tel" maxLength={15} placeholder="9876543210" defaultValue={values?.phone} required /></label>
      <label className="label">
        What is it about?
        <select key={values?.interest} name="interest" className="field" defaultValue={values?.interest ?? "CONSULTATION"}>
          {INTERESTS.map((interest) => <option key={interest} value={interest}>{INTEREST_LABELS[interest]}</option>)}
        </select>
      </label>
      <label className="label">
        Your question (optional)
        <textarea name="details" rows={4} className="field" maxLength={1000} defaultValue={values?.details} placeholder="Which days is the doctor available?" />
      </label>
      <div className="hidden" aria-hidden><label>Fax<input name="fax" tabIndex={-1} autoComplete="off" /></label></div>
      <label className="flex items-start gap-2.5 text-sm">
        <input type="checkbox" name="consent" value="yes" className="check mt-0.5" defaultChecked={values?.consent === "yes"} required />
        <span>The hospital may call or message me about this enquiry. See our <Link href="/privacy" className="link">Privacy Policy</Link>.</span>
      </label>
      <FormMessage error={state?.error} />
      <button type="submit" className="button w-full" disabled={pending}>{pending ? "Sending…" : "Send enquiry"}</button>
    </form>
  );
}

export function PublicFeedbackForm({ code }: { code: string }) {
  const [state, action, pending] = useActionState(sendFeedback, undefined);
  if (state?.done) return <Done title="Thank you">Your feedback has reached the hospital.</Done>;
  return (
    <form action={action} onReset={keepValues} className="space-y-5">
      <input type="hidden" name="code" value={code} />
      <fieldset>
        <legend className="text-sm font-medium">How was your visit?</legend>
        <div className="mt-2 grid gap-2 sm:grid-cols-5">
          {[5, 4, 3, 2, 1].map((rating) => (
            <label key={rating} className="flex cursor-pointer items-center gap-3 rounded-lg border border-line px-4 py-3 has-checked:border-brand has-checked:bg-brand-soft has-checked:text-brand-dark sm:flex-col sm:gap-1.5 sm:px-1 sm:text-center">
              <input type="radio" name="rating" value={rating} className="check" defaultChecked={state?.values?.rating === String(rating)} required />
              <span className="text-sm">{RATING_LABELS[rating]}</span>
            </label>
          ))}
        </div>
      </fieldset>
      <label className="label">
        Anything you want to tell us? (optional)
        <textarea name="comment" rows={4} className="field" maxLength={1000} defaultValue={state?.values?.comment} />
      </label>
      <FormMessage error={state?.error} />
      <button type="submit" className="button w-full" disabled={pending}>{pending ? "Sending…" : "Send feedback"}</button>
    </form>
  );
}
