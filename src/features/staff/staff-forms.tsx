"use client";

import { useActionState } from "react";
import { FormMessage } from "@/components/form-message";
import { ROLE_LABELS, ROLES } from "@/config/roles";
import type { Role } from "@/generated/prisma/enums";
import { addStaff, resetPassword, updateDetails, updateStaff } from "./actions";

function RoleOptions() {
  return ROLES.map((role) => <option key={role} value={role}>{ROLE_LABELS[role]}</option>);
}

export function AddStaffForm() {
  const [state, action, pending] = useActionState(addStaff, undefined);
  const values = state?.values;
  return (
    <form action={action} className="space-y-4">
      <FormMessage error={state?.error} success={state?.success} />
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <label className="label">
          Full name
          <input name="name" className="field" autoComplete="off" defaultValue={values?.name} required />
        </label>
        <label className="label">
          Username
          <input name="username" className="field" autoComplete="off" autoCapitalize="none" defaultValue={values?.username} required />
        </label>
        <label className="label">
          Phone (optional)
          <input name="phone" type="tel" className="field" autoComplete="off" defaultValue={values?.phone} />
        </label>
        <label className="label">
          Role
          {/* The key makes the select pick up the returned value after an error. */}
          <select key={values?.role} name="role" className="field" defaultValue={values?.role ?? ""} required>
            <option value="" disabled>Choose a role</option>
            <RoleOptions />
          </select>
        </label>
        <label className="label">
          Temporary password
          <input name="password" type="password" className="field" autoComplete="new-password" minLength={8} required />
        </label>
      </div>
      <button type="submit" className="button" disabled={pending}>{pending ? "Adding…" : "Add staff member"}</button>
    </form>
  );
}

type Details = { id: string; name: string; phone: string | null; role: Role; speciality: string | null };

export function EditDetailsForm({ id, name, phone, role, speciality }: Details) {
  const [state, action, pending] = useActionState(updateDetails, undefined);
  const values = state?.values;
  return (
    <form action={action} className="space-y-3 pt-4">
      <input type="hidden" name="id" value={id} />
      <div className="flex flex-wrap items-end gap-3">
        <label className="label min-w-48 flex-1">
          Full name
          <input name="name" className="field" autoComplete="off" maxLength={100} defaultValue={values?.name ?? name} required />
        </label>
        <label className="label min-w-40 flex-1">
          Phone (optional)
          <input name="phone" type="tel" className="field" autoComplete="off" defaultValue={values?.phone ?? phone ?? ""} />
        </label>
        {role === "DOCTOR" && (
          <label className="label min-w-48 flex-1">
            Speciality (optional)
            <input name="speciality" className="field" autoComplete="off" maxLength={80} defaultValue={values?.speciality ?? speciality ?? ""} />
          </label>
        )}
        <button type="submit" className="button-quiet" disabled={pending}>{pending ? "Saving…" : "Save details"}</button>
      </div>
      {role === "DOCTOR" && <p className="text-sm text-muted">Patients see this name and speciality on the online booking page.</p>}
      <FormMessage error={state?.error} success={state?.success} />
    </form>
  );
}

export function EditStaffForms({ id, role, active }: { id: string; role: Role; active: boolean }) {
  const [update, updateAction, updating] = useActionState(updateStaff, undefined);
  const [reset, resetAction, resetting] = useActionState(resetPassword, undefined);
  return (
    <div className="grid gap-6 pt-4 pb-2 lg:grid-cols-2">
      <form action={updateAction} className="space-y-3">
        <input type="hidden" name="id" value={id} />
        <div className="flex flex-wrap items-end gap-3">
          <label className="label min-w-32 flex-1">
            Role
            <select key={role} name="role" className="field" defaultValue={role}><RoleOptions /></select>
          </label>
          <label className="label min-w-32 flex-1">
            Status
            <select key={String(active)} name="active" className="field" defaultValue={String(active)}>
              <option value="true">Active</option>
              <option value="false">Deactivated</option>
            </select>
          </label>
          <button type="submit" className="button-quiet" disabled={updating}>Save</button>
        </div>
        <FormMessage error={update?.error} success={update?.success} />
      </form>
      <form action={resetAction} className="space-y-3">
        <input type="hidden" name="id" value={id} />
        <div className="flex flex-wrap items-end gap-3">
          <label className="label min-w-40 flex-1">
            New temporary password
            <input name="password" type="password" className="field" autoComplete="new-password" minLength={8} required />
          </label>
          <button type="submit" className="button-quiet" disabled={resetting}>Reset password</button>
        </div>
        <FormMessage error={reset?.error} success={reset?.success} />
      </form>
    </div>
  );
}
