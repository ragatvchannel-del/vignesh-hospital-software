"use client";

import { RefreshCw, Repeat } from "lucide-react";
import { useRouter } from "next/navigation";
import { useActionState, useEffect, useState } from "react";
import { FormMessage } from "@/components/form-message";
import { checkAutopay, startAutopay, stopAutopay } from "./autopay-actions";

/** React clears a form after its action runs; keep what was typed instead. */
const keepValues = (event: React.FormEvent) => event.preventDefault();

export function StartAutopayForm({ planId, again }: { planId: string; again: boolean }) {
  const [state, action, pending] = useActionState(startAutopay, undefined);
  return (
    <details className="mt-4 border-t border-line pt-3" open={Boolean(state?.error)}>
      <summary className="flex w-fit cursor-pointer items-center gap-2 text-sm font-medium">
        <Repeat size={16} aria-hidden />{again ? "Set up UPI AutoPay again" : "Set up UPI AutoPay"}
      </summary>
      <form action={action} onReset={keepValues} className="mt-3 space-y-3">
        <p className="text-sm text-muted">
          The customer approves once in their UPI app. Each instalment is then debited on its due date, and their bank tells them a day before.
        </p>
        <input type="hidden" name="planId" value={planId} />
        <label className="label">
          Customer&apos;s email (optional)
          <input name="email" type="email" className="field" autoComplete="off" maxLength={100} placeholder="Leave empty to use the hospital's" />
        </label>
        <FormMessage error={state?.error} />
        <button type="submit" className="button w-full" disabled={pending}>{pending ? "Setting up…" : "Make the approval link"}</button>
      </form>
    </details>
  );
}

export function CheckAutopayButton({ billId }: { billId: string }) {
  const [state, action, pending] = useActionState(checkAutopay, undefined);
  return (
    <form action={action} className="space-y-2">
      <input type="hidden" name="billId" value={billId} />
      <FormMessage error={state?.error} />
      <button type="submit" className="button-quiet w-full" disabled={pending}>
        <RefreshCw size={16} aria-hidden className={pending ? "animate-spin" : ""} />{pending ? "Checking…" : "Check with Cashfree now"}
      </button>
    </form>
  );
}

export function StopAutopayForm({ mandateId }: { mandateId: string }) {
  const [state, action, pending] = useActionState(stopAutopay, undefined);
  return (
    <form action={action} className="space-y-2" onSubmit={(e) => { if (!confirm("Stop UPI AutoPay for this plan? Debits not yet taken are cancelled.")) e.preventDefault(); }}>
      <input type="hidden" name="mandateId" value={mandateId} />
      <FormMessage error={state?.error} />
      <button type="submit" className="button-quiet w-full text-danger" disabled={pending}>{pending ? "Stopping…" : "Stop AutoPay"}</button>
    </form>
  );
}

/** Reloads the page after a few seconds while the bank confirms an approval. */
export function RefreshSoon({ href }: { href: string }) {
  const router = useRouter();
  useEffect(() => {
    const timer = setTimeout(() => router.replace(href), 4000);
    return () => clearTimeout(timer);
  }, [router, href]);
  return null;
}

type SubscriptionsCheckout = {
  subscriptionsCheckout: (options: { subsSessionId: string; redirectTarget: "_self" }) => Promise<{ error?: { message?: string } } | undefined>;
};

/** Cashfree's own script, loaded only when the customer taps the button. */
function loadCashfree() {
  return new Promise<(options: { mode: "sandbox" | "production" }) => SubscriptionsCheckout>((resolve, reject) => {
    const ready = () => (window as unknown as { Cashfree?: (options: { mode: "sandbox" | "production" }) => SubscriptionsCheckout }).Cashfree;
    if (ready()) return resolve(ready()!);
    const script = document.createElement("script");
    script.src = "https://sdk.cashfree.com/js/v3/cashfree.js";
    script.onload = () => (ready() ? resolve(ready()!) : reject(new Error("not loaded")));
    script.onerror = () => reject(new Error("not loaded"));
    document.head.appendChild(script);
  });
}

/** On the customer's phone: opens Cashfree, where they approve the mandate in their UPI app. */
export function ApproveAutopayButton({ sessionId, mode, maxLabel }: { sessionId: string; mode: "sandbox" | "production"; maxLabel: string }) {
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  async function open() {
    setBusy(true);
    setProblem(null);
    try {
      const Cashfree = await loadCashfree();
      const result = await Cashfree({ mode }).subscriptionsCheckout({ subsSessionId: sessionId, redirectTarget: "_self" });
      if (result?.error) setProblem(result.error.message ?? "AutoPay could not be started.");
    } catch {
      setProblem("Cashfree's page could not be opened. Check your internet and try again.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="space-y-3">
      <FormMessage error={problem ?? undefined} />
      <button type="button" className="button w-full" onClick={open} disabled={busy}>{busy ? "Opening…" : "Approve AutoPay in my UPI app"}</button>
      <p className="text-center text-xs text-muted">
        On Cashfree&apos;s secure page. ₹1 is taken to check the account and returned. Each debit is at most {maxLabel}.
      </p>
    </div>
  );
}
