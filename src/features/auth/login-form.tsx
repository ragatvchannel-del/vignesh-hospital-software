"use client";

import { useActionState } from "react";
import { FormMessage } from "@/components/form-message";
import { login } from "./actions";

export function LoginForm() {
  const [state, action, pending] = useActionState(login, undefined);
  return (
    <form action={action} className="space-y-4">
      <FormMessage error={state?.error} />
      <label className="label">
        Username
        <input name="username" className="field" autoComplete="username" autoCapitalize="none" defaultValue={state?.username} required />
      </label>
      <label className="label">
        Password
        <input name="password" type="password" className="field" autoComplete="current-password" required />
      </label>
      <button type="submit" className="button w-full" disabled={pending}>{pending ? "Signing in…" : "Sign in"}</button>
    </form>
  );
}
