"use client";

import { useActionState } from "react";
import { FormMessage } from "@/components/form-message";
import { changePassword } from "./actions";

export function PasswordForm() {
  const [state, action, pending] = useActionState(changePassword, undefined);
  return (
    <form action={action} className="card space-y-4 p-5 sm:p-6">
      <FormMessage error={state?.error} />
      <label className="label">
        Current password
        <input name="current" type="password" className="field" autoComplete="current-password" required />
      </label>
      <label className="label">
        New password (at least 8 characters)
        <input name="next" type="password" className="field" autoComplete="new-password" minLength={8} required />
      </label>
      <label className="label">
        New password again
        <input name="confirm" type="password" className="field" autoComplete="new-password" minLength={8} required />
      </label>
      <button type="submit" className="button" disabled={pending}>{pending ? "Saving…" : "Change password"}</button>
    </form>
  );
}
