"use client";

import { CreditCard, RefreshCw } from "lucide-react";
import { useActionState, useState } from "react";
import { FormMessage } from "@/components/form-message";
import { moneyToInput } from "./money";
import { cancelPayLink, checkPayLinks, makePayLink } from "./pay-link-actions";

/** React clears a form after its action runs; keep what was typed instead. */
const keepValues = (event: React.FormEvent) => event.preventDefault();

export function MakePayLinkForm({ billId, roomPaise, suggestedPaise, phone }: {
  billId: string; roomPaise: number; suggestedPaise: number; phone: string | null;
}) {
  const [state, action, pending] = useActionState(makePayLink, undefined);
  return (
    <details className="mt-3" open={Boolean(state?.error)}>
      <summary className="flex w-fit cursor-pointer items-center gap-2 text-sm font-medium">
        <CreditCard size={16} aria-hidden />Make a payment link
      </summary>
      <form action={action} onReset={keepValues} className="mt-3 space-y-3">
        <input type="hidden" name="billId" value={billId} />
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-1">
          <label className="label">
            Ask the customer for (₹)
            <input key={`${roomPaise}-${suggestedPaise}`} name="amount" inputMode="decimal" className="field" autoComplete="off" defaultValue={moneyToInput(Math.min(suggestedPaise, roomPaise))} required />
          </label>
          <label className="label">
            Customer&apos;s mobile
            <input name="phone" type="tel" inputMode="tel" className="field" autoComplete="off" maxLength={15} defaultValue={phone ?? ""} required />
          </label>
        </div>
        <FormMessage error={state?.error} />
        <button type="submit" className="button w-full" disabled={pending}>{pending ? "Making the link…" : "Make the link"}</button>
      </form>
    </details>
  );
}

export function CheckPayLinksButton({ billId }: { billId: string }) {
  const [state, action, pending] = useActionState(checkPayLinks, undefined);
  return (
    <form action={action} className="space-y-2">
      <input type="hidden" name="billId" value={billId} />
      <FormMessage error={state?.error} />
      <button type="submit" className="button-quiet w-full" disabled={pending}>
        <RefreshCw size={16} aria-hidden className={pending ? "animate-spin" : ""} />{pending ? "Checking…" : "Check payment now"}
      </button>
    </form>
  );
}

export function CancelPayLinkForm({ linkId }: { linkId: string }) {
  const [state, action, pending] = useActionState(cancelPayLink, undefined);
  return (
    <form action={action} className="space-y-2" onSubmit={(e) => { if (!confirm("Cancel this payment link? The customer will not be able to pay through it.")) e.preventDefault(); }}>
      <input type="hidden" name="linkId" value={linkId} />
      <FormMessage error={state?.error} />
      <button type="submit" className="button-quiet w-full text-danger" disabled={pending}>{pending ? "Cancelling…" : "Cancel link"}</button>
    </form>
  );
}

/** Cashfree's own script, loaded only when the customer taps the button. */
function loadCashfree() {
  return new Promise<NonNullable<Window["Cashfree"]>>((resolve, reject) => {
    if (window.Cashfree) return resolve(window.Cashfree);
    const script = document.createElement("script");
    script.src = "https://sdk.cashfree.com/js/v3/cashfree.js";
    script.onload = () => (window.Cashfree ? resolve(window.Cashfree) : reject(new Error("not loaded")));
    script.onerror = () => reject(new Error("not loaded"));
    document.head.appendChild(script);
  });
}

/** On the customer's phone: opens Cashfree's page, where they choose card EMI, card, UPI or net banking. */
export function PayLinkButton({ sessionId, mode, amountLabel }: { sessionId: string; mode: "sandbox" | "production"; amountLabel: string }) {
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  async function open() {
    setBusy(true);
    setProblem(null);
    try {
      const Cashfree = await loadCashfree();
      const result = await Cashfree({ mode }).checkout({ paymentSessionId: sessionId, redirectTarget: "_self" });
      if (result?.error) setProblem(result.error.message ?? "The payment could not be started.");
    } catch {
      setProblem("Cashfree's page could not be opened. Check your internet and try again.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="space-y-3">
      <FormMessage error={problem ?? undefined} />
      <button type="button" className="button w-full" onClick={open} disabled={busy}>{busy ? "Opening…" : `Pay ${amountLabel}`}</button>
    </div>
  );
}
