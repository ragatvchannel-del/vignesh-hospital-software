"use client";

import { CheckCircle2, LoaderCircle } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import { formatClock } from "@/lib/dates";

type Props = {
  /** Each doctor with the dates they have opened. */
  doctors: { id: string; label: string; days: { day: string; label: string }[] }[];
  doctorId: string;
  day: string;
  /** What is open on the day shown, in words; null until a doctor is chosen. */
  summary: string | null;
  open: boolean;
};

/** Doctor and date on the booking page. The button checks the sessions again and says what is open. */
export function SlotPicker({ doctors, doctorId, day, summary, open }: Props) {
  const router = useRouter();
  const [checking, startChecking] = useTransition();
  const [checkedAt, setCheckedAt] = useState<string | null>(null);
  const [chosen, setChosen] = useState(doctorId);
  const days = doctors.find((d) => d.id === chosen)?.days ?? [];
  const result = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (checkedAt && !checking) result.current?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }, [checkedAt, checking]);

  function check(form: HTMLFormElement) {
    const data = new FormData(form);
    const query = new URLSearchParams({ doctor: String(data.get("doctor")), date: String(data.get("date") ?? "") });
    startChecking(() => {
      router.replace(`/customer-booking?${query}`, { scroll: false });
      // The address may be the same as before; ask for the free places again anyway.
      router.refresh();
    });
    setCheckedAt(formatClock(new Date()));
  }

  return (
    <div className="space-y-4">
      {/* Works as a plain form too, before the page's script has loaded. */}
      <form
        method="get"
        action="/customer-booking"
        onSubmit={(event) => { event.preventDefault(); check(event.currentTarget); }}
        className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_12rem_auto] sm:items-end"
      >
        <label className="label">
          Doctor
          <select key={doctorId} name="doctor" className="field" defaultValue={doctorId} onChange={(event) => setChosen(event.target.value)} required>
            <option value="" disabled>Choose a doctor</option>
            {doctors.map((d) => <option key={d.id} value={d.id}>{d.label}</option>)}
          </select>
        </label>
        <label className="label">
          Date
          <select key={`${chosen}:${day}`} name="date" className="field" defaultValue={days.some((d) => d.day === day) ? day : days[0]?.day} disabled={days.length === 0} required>
            {days.length === 0 && <option value="">{chosen ? "No dates open" : "Choose a doctor first"}</option>}
            {days.map((d) => <option key={d.day} value={d.day}>{d.label}</option>)}
          </select>
        </label>
        <button type="submit" className="button-quiet" disabled={checking}>
          {checking && <LoaderCircle size={16} className="animate-spin" aria-hidden />}
          {checking ? "Checking…" : "Check slots"}
        </button>
      </form>
      <div ref={result} role="status">
        {summary && (
          <p className={`flex items-start gap-2 rounded-lg px-4 py-3 text-sm ${open ? "bg-brand-soft text-brand-dark" : "bg-wait-soft text-wait"}`}>
            {open && <CheckCircle2 size={18} className="mt-px shrink-0" aria-hidden />}
            <span>
              {checking ? "Checking the sessions…" : summary}
              {!checking && checkedAt && <span className="block text-xs">Checked at {checkedAt}</span>}
            </span>
          </p>
        )}
      </div>
    </div>
  );
}
