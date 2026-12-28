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
    upiQrLink: string | null;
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
          <span className="block text-sm text-muted">Turns on the public /customer-booking page for online video consultations.</span>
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

      <label className="label">
        Exact link from your UPI QR (optional)
        <input
          name="upiQrLink"
          className="field font-mono text-sm"
          defaultValue={settings.upiQrLink ?? ""}
          placeholder="upi://pay?pa=paytmqr...@ptys&pn=Paytm&tn=Verified%20Paytm%20Account"
          autoComplete="off"
          maxLength={500}
        />
        <span className="text-xs font-normal text-muted">
          Fill this if UPI apps refuse payments to your UPI ID with &quot;UPI ID not available&quot; (common with Paytm QR IDs).
          Patients then scan the same QR as your counter stand and type the fee themselves, so check the amount when you confirm a UTR.
          Leave empty to fill the amount in for them.
        </span>
      </label>

      <FormMessage error={state?.error} success={state?.success} />

      <button type="submit" className="button" disabled={pending}>
        {pending ? "Saving…" : "Save online settings"}
      </button>
    </form>
  );
}
