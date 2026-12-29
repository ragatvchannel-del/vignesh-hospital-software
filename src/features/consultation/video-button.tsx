"use client";

import { Video } from "lucide-react";
import { useRouter } from "next/navigation";
import { useActionState, useEffect } from "react";
import { FormMessage } from "@/components/form-message";
import { joinAsDoctor, joinAsPatient } from "./actions";

export function DoctorJoinButton({ appointmentId, label = "Join video call", compact = false }: { appointmentId: string; label?: string; compact?: boolean }) {
  const [state, action, pending] = useActionState(joinAsDoctor, undefined);
  return (
    <form action={action} className="space-y-2">
      <input type="hidden" name="appointmentId" value={appointmentId} />
      <button type="submit" className={`button ${compact ? "button-small" : ""}`} disabled={pending}>
        <Video size={16} aria-hidden />
        {pending ? "Opening call…" : label}
      </button>
      {state?.error && <FormMessage error={state.error} />}
    </form>
  );
}

/** Shows the Join button by itself when the doctor's time comes, if the page is left open. */
export function OpenLater({ at }: { at: number }) {
  const router = useRouter();
  useEffect(() => {
    const check = () => { if (Date.now() >= at) router.refresh(); };
    const timer = setInterval(check, 15_000);
    return () => clearInterval(timer);
  }, [at, router]);
  return null;
}

export function PatientJoinButton({ code }: { code: string }) {
  const [state, action, pending] = useActionState(joinAsPatient, undefined);
  return (
    <form action={action} className="space-y-3">
      <input type="hidden" name="code" value={code} />
      <button type="submit" className="button h-12 w-full text-base" disabled={pending}>
        <Video size={18} aria-hidden />
        {pending ? "Opening video call…" : "Join video consultation"}
      </button>
      <FormMessage error={state?.error} />
    </form>
  );
}
