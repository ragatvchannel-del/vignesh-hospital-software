"use client";

import { useRouter } from "next/navigation";
import { useTransition } from "react";

type Props = {
  path: string;
  /** Other address values to keep, such as the chosen patient. */
  keep?: Record<string, string>;
  date: string;
  minDate?: string;
  maxDate?: string;
  doctorId: string;
  doctors: { id: string; label: string }[];
  /** Label for "no doctor chosen". Leave out to hide the doctor list. */
  anyDoctor?: string;
};

/** Date and doctor pickers that reload the page with the new choice. */
export function DayControls({ path, keep, date, minDate, maxDate, doctorId, doctors, anyDoctor }: Props) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();

  function choose(change: { date?: string; doctor?: string }) {
    const next = { ...keep, date, doctor: doctorId, ...change };
    if (!next.date) return;
    const query = new URLSearchParams(Object.entries(next).filter(([, value]) => value));
    startTransition(() => router.replace(`${path}?${query}`, { scroll: false }));
  }

  return (
    <div className="flex flex-wrap gap-4" aria-busy={pending}>
      {anyDoctor && (
        <label className="label min-w-56 flex-1 sm:flex-none">
          Doctor
          <select className="field" value={doctorId} onChange={(event) => choose({ doctor: event.target.value })}>
            <option value="">{anyDoctor}</option>
            {doctors.map((doctor) => <option key={doctor.id} value={doctor.id}>{doctor.label}</option>)}
          </select>
        </label>
      )}
      <label className="label min-w-40 flex-1 sm:flex-none">
        Date
        <input
          key={date}
          type="date"
          className="field"
          defaultValue={date}
          min={minDate}
          max={maxDate}
          onChange={(event) => event.target.validity.valid && choose({ date: event.target.value })}
        />
      </label>
    </div>
  );
}
