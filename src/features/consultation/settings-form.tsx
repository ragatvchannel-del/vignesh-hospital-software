"use client";

import { useActionState } from "react";
import { FormMessage } from "@/components/form-message";
import { moneyToInput } from "@/features/billing/money";
import { saveOnlineSettings } from "./actions";

type Props = {
  settings: {
    onlineEnabled: boolean;
    onlineFeePaise: number;
    upiId: string | null;
    upiName: string | null;
  };
};

export function OnlineSettingsForm({ settings }: Props) {
  const [state, action, pending] = useActionState(saveOnlineSettings, undefined);
  return (
    <form action={action} onReset={(event) => event.preventDefault()} className="card space-y-5 p-5 sm:p-6">
      <label className="flex items-start gap-3">
        <input
          type="checkbox"
          name="onlineEnabled"
          value="yes"
          defaultChecked={settings.onlineEnabled}
          className="check mt-1"
        />
        <span>
          <span className="font-medium">Allow patients to book online</span>
          <span className="block text-sm text-muted">Turns on the public /book page for online video consultations.</span>
        </span>
      </label>

      <div className="grid gap-4 sm:grid-cols-2">
        <label className="label">
          Consultation fee (₹)
          <input
            name="onlineFee"
            className="field"
            inputMode="decimal"
            defaultValue={settings.onlineFeePaise === 0 ? "0" : moneyToInput(settings.onlineFeePaise)}
            placeholder="0 for free"
          />
        </label>
        <label className="label">
          UPI ID (optional)
          <input
            name="upiId"
            className="field"
            defaultValue={settings.upiId ?? ""}
            placeholder="vigneshhospital@okicici"
            autoComplete="off"
          />
        </label>
      </div>

      <label className="label max-w-sm">
        UPI payee name (optional)
        <input
          name="upiName"
          className="field"
          defaultValue={settings.upiName ?? ""}
          placeholder="Vignesh Hospital"
          autoComplete="off"
        />
      </label>

      <FormMessage error={state?.error} success={state?.success} />

      <button type="submit" className="button" disabled={pending}>
        {pending ? "Saving…" : "Save online settings"}
      </button>
    </form>
  );
}
