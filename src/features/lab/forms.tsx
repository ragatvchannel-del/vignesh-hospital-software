"use client";

import { ArrowDown, ArrowUp, Plus, Trash2 } from "lucide-react";
import { useActionState, useState } from "react";
import { FormMessage } from "@/components/form-message";
import type { SampleType } from "@/generated/prisma/enums";
import { formatMoney, moneyToInput } from "@/features/billing/money";
import { addStarterTests, cancelOrder, collectSample, createOrder, reopenReport, saveResults, saveTest } from "./actions";
import { FLAG_LABELS, flagFor, isNumber, rangeText, SAMPLE_LABELS, SAMPLES, STARTER_TESTS } from "./rules";

/** React clears a form after its action runs; keep what was typed instead. */
const keepValues = (event: React.FormEvent) => event.preventDefault();

/* ─────────────────────────── Test set-up ─────────────────────────── */

type Parameter = { name: string; unit: string; low: string; high: string; femaleLow: string; femaleHigh: string; normalText: string };
const BLANK: Parameter = { name: "", unit: "", low: "", high: "", femaleLow: "", femaleHigh: "", normalText: "" };

type TestValues = {
  id: string; name: string; pricePaise: number; sample: SampleType; method: string | null; active: boolean;
  parameters: { name: string; unit: string | null; low: string | null; high: string | null; femaleLow: string | null; femaleHigh: string | null; normalText: string | null }[];
};

export function TestForm({ test }: { test?: TestValues }) {
  const [state, action, pending] = useActionState(saveTest, undefined);
  const [rows, setRows] = useState<Parameter[]>(
    test?.parameters.length
      ? test.parameters.map((p) => ({
          name: p.name, unit: p.unit ?? "", low: p.low ?? "", high: p.high ?? "",
          femaleLow: p.femaleLow ?? "", femaleHigh: p.femaleHigh ?? "", normalText: p.normalText ?? "",
        }))
      : [{ ...BLANK, name: "Result" }],
  );
  const values: Record<string, string> = {
    sample: "BLOOD",
    ...(test && {
      name: test.name, price: moneyToInput(test.pricePaise), sample: test.sample, method: test.method ?? "", active: String(test.active),
    }),
    ...state?.values,
  };

  const change = (index: number, field: keyof Parameter, value: string) =>
    setRows((current) => current.map((row, i) => (i === index ? { ...row, [field]: value } : row)));
  const shift = (index: number, by: number) =>
    setRows((current) => {
      const next = [...current];
      [next[index], next[index + by]] = [next[index + by], next[index]];
      return next;
    });

  return (
    <form action={action} onReset={keepValues} className="space-y-6">
      {test && <input type="hidden" name="id" value={test.id} />}
      <input type="hidden" name="parameters" value={JSON.stringify(rows)} />

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <label className="label sm:col-span-2">Test name<input name="name" className="field" autoComplete="off" maxLength={120} defaultValue={values.name} required /></label>
        <label className="label">Price (₹)<input name="price" inputMode="decimal" className="field" autoComplete="off" defaultValue={values.price} required /></label>
        <label className="label">
          Sample
          <select key={values.sample} name="sample" className="field" defaultValue={values.sample}>
            {SAMPLES.map((sample) => <option key={sample} value={sample}>{SAMPLE_LABELS[sample]}</option>)}
          </select>
        </label>
        <label className="label sm:col-span-2">Method (optional, printed on the report)<input name="method" className="field" autoComplete="off" maxLength={80} defaultValue={values.method} placeholder="e.g. Rapid card test" /></label>
        {test && (
          <label className="label">
            Status
            <select key={values.active} name="active" className="field" defaultValue={values.active}>
              <option value="true">Offered</option>
              <option value="false">Not offered</option>
            </select>
          </label>
        )}
      </div>

      <fieldset className="space-y-3">
        <legend className="mb-1 text-base font-semibold">Parameters</legend>
        <p className="text-sm text-muted">
          One line per result. Give low and high values for numbers, so results outside them are flagged. Fill the women&apos;s range only when it is different.
          For results in words, such as Negative, write the normal value instead.
        </p>
        {rows.map((row, index) => (
          <div key={index} className="grid gap-3 rounded-lg border border-line p-3 sm:grid-cols-6 lg:grid-cols-[minmax(0,1.6fr)_6rem_5.5rem_5.5rem_5.5rem_5.5rem_minmax(0,1.2fr)_auto]">
            <label className="label text-xs sm:col-span-4 lg:col-span-1">Name<input className="field mt-1" value={row.name} maxLength={80} onChange={(e) => change(index, "name", e.target.value)} /></label>
            <label className="label text-xs sm:col-span-2 lg:col-span-1">Unit<input className="field mt-1" value={row.unit} maxLength={30} onChange={(e) => change(index, "unit", e.target.value)} placeholder="mg/dL" /></label>
            <label className="label text-xs">Low<input className="field mt-1" inputMode="decimal" value={row.low} onChange={(e) => change(index, "low", e.target.value)} /></label>
            <label className="label text-xs">High<input className="field mt-1" inputMode="decimal" value={row.high} onChange={(e) => change(index, "high", e.target.value)} /></label>
            <label className="label text-xs">Women low<input className="field mt-1" inputMode="decimal" value={row.femaleLow} onChange={(e) => change(index, "femaleLow", e.target.value)} /></label>
            <label className="label text-xs">Women high<input className="field mt-1" inputMode="decimal" value={row.femaleHigh} onChange={(e) => change(index, "femaleHigh", e.target.value)} /></label>
            <label className="label text-xs sm:col-span-4 lg:col-span-1">Normal value in words<input className="field mt-1" value={row.normalText} maxLength={120} onChange={(e) => change(index, "normalText", e.target.value)} placeholder="e.g. Negative" /></label>
            <div className="flex items-end gap-1 sm:col-span-2 lg:col-span-1">
              <button type="button" className="button-quiet h-10 px-2" disabled={index === 0} onClick={() => shift(index, -1)} aria-label={`Move ${row.name || "parameter"} up`}><ArrowUp size={15} aria-hidden /></button>
              <button type="button" className="button-quiet h-10 px-2" disabled={index === rows.length - 1} onClick={() => shift(index, 1)} aria-label={`Move ${row.name || "parameter"} down`}><ArrowDown size={15} aria-hidden /></button>
              <button
                type="button"
                className="button-quiet h-10 px-2 text-muted hover:text-danger"
                onClick={() => setRows((current) => (current.length === 1 ? [{ ...BLANK }] : current.filter((_, i) => i !== index)))}
                aria-label={`Remove ${row.name || "parameter"}`}
              >
                <Trash2 size={15} aria-hidden />
              </button>
            </div>
          </div>
        ))}
        <button type="button" className="button-quiet button-small" onClick={() => setRows((current) => [...current, { ...BLANK }])}>
          <Plus size={15} aria-hidden />Add parameter
        </button>
      </fieldset>

      <FormMessage error={state?.error} success={state?.success} />
      <button type="submit" className="button" disabled={pending}>{pending ? "Saving…" : test ? "Save test" : "Add test"}</button>
    </form>
  );
}

export function StarterForm({ existing }: { existing: string[] }) {
  const [state, action, pending] = useActionState(addStarterTests, undefined);
  const values = state?.values ?? {};
  return (
    <form action={action} onReset={keepValues} className="space-y-5">
      <ul className="card divide-y divide-line">
        {STARTER_TESTS.map((test, index) => {
          const added = existing.includes(test.name.toLowerCase());
          return (
            <li key={test.name} className="grid gap-3 px-4 py-3.5 sm:grid-cols-[minmax(0,1fr)_9rem] sm:items-center sm:px-5">
              <label className="flex items-start gap-3">
                <input type="checkbox" name="pick" value={index} className="check mt-1" disabled={added} />
                <span className="min-w-0">
                  <span className="block font-medium">{test.name}{added && <span className="font-normal text-muted"> (already added)</span>}</span>
                  <span className="block text-sm text-muted">
                    {SAMPLE_LABELS[test.sample]} · {test.parameters.map((p) => p.name).join(", ")}
                  </span>
                </span>
              </label>
              {!added && (
                <label className="label text-sm">
                  Price (₹)
                  <input name={`price${index}`} inputMode="decimal" className="field" autoComplete="off" defaultValue={values[`price${index}`]} />
                </label>
              )}
            </li>
          );
        })}
      </ul>
      <FormMessage error={state?.error} success={state?.success} />
      <button type="submit" className="button" disabled={pending}>{pending ? "Adding…" : "Add ticked tests"}</button>
    </form>
  );
}

/* ─────────────────────────── Ordering ─────────────────────────── */

type TestOption = { id: string; name: string; pricePaise: number; sample: SampleType };

type OrderProps = {
  patientId: string;
  appointmentId: string | null;
  tests: TestOption[];
  doctors: { id: string; name: string }[];
  defaultDoctorId: string | null;
  /** Doctors always order in their own name. */
  isDoctor: boolean;
};

export function OrderForm({ patientId, appointmentId, tests, doctors, defaultDoctorId, isDoctor }: OrderProps) {
  const [state, action, pending] = useActionState(createOrder, undefined);
  const [picked, setPicked] = useState<string[]>([]);
  const [search, setSearch] = useState("");
  const words = search.toLowerCase().split(/\s+/).filter(Boolean);
  const shown = tests.filter((test) => picked.includes(test.id) || words.every((word) => test.name.toLowerCase().includes(word)));
  const total = tests.filter((test) => picked.includes(test.id)).reduce((sum, test) => sum + test.pricePaise, 0);
  const toggle = (id: string) => setPicked((current) => (current.includes(id) ? current.filter((x) => x !== id) : [...current, id]));

  return (
    <form action={action} onReset={keepValues} className="grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_22rem]">
      <input type="hidden" name="patientId" value={patientId} />
      <input type="hidden" name="appointmentId" value={appointmentId ?? ""} />
      {picked.map((id) => <input key={id} type="hidden" name="test" value={id} />)}

      <section className="card space-y-4 p-5">
        <label className="label">
          Find a test
          <input type="search" className="field" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="e.g. sugar, CBC, thyroid" autoFocus />
        </label>
        {shown.length === 0 ? (
          <p className="py-6 text-center text-muted">No test matches.</p>
        ) : (
          <ul className="divide-y divide-line rounded-lg border border-line">
            {shown.map((test) => (
              <li key={test.id}>
                <label className="flex cursor-pointer items-center gap-3 px-4 py-3 hover:bg-canvas">
                  <input type="checkbox" className="check" checked={picked.includes(test.id)} onChange={() => toggle(test.id)} />
                  <span className="min-w-0 flex-1">
                    <span className="block font-medium">{test.name}</span>
                    <span className="block text-sm text-muted">{SAMPLE_LABELS[test.sample]}</span>
                  </span>
                  <span className="tabular-nums">{formatMoney(test.pricePaise)}</span>
                </label>
              </li>
            ))}
          </ul>
        )}
      </section>

      <aside className="card space-y-4 p-5 xl:sticky xl:top-6">
        <h2 className="text-base font-semibold">Order</h2>
        {picked.length === 0 ? (
          <p className="text-sm text-muted">Tick the tests to order.</p>
        ) : (
          <ul className="space-y-1 text-sm">
            {tests.filter((test) => picked.includes(test.id)).map((test) => (
              <li key={test.id} className="flex justify-between gap-3"><span>{test.name}</span><span className="tabular-nums">{formatMoney(test.pricePaise)}</span></li>
            ))}
            <li className="flex justify-between gap-3 border-t border-line pt-2 font-medium"><span>Total</span><span className="tabular-nums">{formatMoney(total)}</span></li>
          </ul>
        )}
        {!isDoctor && (
          <label className="label">
            Asked for by
            <select name="doctorId" className="field" defaultValue={state?.values?.doctorId ?? defaultDoctorId ?? ""}>
              <option value="">No doctor (self or outside slip)</option>
              {doctors.map((doctor) => <option key={doctor.id} value={doctor.id}>{doctor.name}</option>)}
            </select>
          </label>
        )}
        {isDoctor && <input type="hidden" name="doctorId" value="" />}
        <label className="label">
          Note for the lab (optional)
          <textarea name="note" rows={2} maxLength={300} className="field" defaultValue={state?.values?.note} placeholder="e.g. Fasting since 10 pm" />
        </label>
        <FormMessage error={state?.error} />
        <button type="submit" className="button w-full" disabled={pending || picked.length === 0}>
          {pending ? "Ordering…" : `Order ${picked.length || ""} ${picked.length === 1 ? "test" : "tests"}`}
        </button>
      </aside>
    </form>
  );
}

/* ─────────────────────────── Lab work ─────────────────────────── */

export function CollectButton({ orderId }: { orderId: string }) {
  const [state, action, pending] = useActionState(collectSample, undefined);
  return (
    <form action={action} className="space-y-2">
      <input type="hidden" name="id" value={orderId} />
      <button type="submit" className="button" disabled={pending}>{pending ? "Saving…" : "Sample collected"}</button>
      <FormMessage error={state?.error} success={state?.success} />
    </form>
  );
}

type ResultRow = { id: string; name: string; unit: string | null; low: string | null; high: string | null; normalText: string | null; value: string | null; flag: string | null };
type ResultItem = { id: string; name: string; method: string | null; results: ResultRow[] };

export function ResultsForm({ orderId, items, remarks }: { orderId: string; items: ResultItem[]; remarks: string }) {
  const [state, action, pending] = useActionState(saveResults, undefined);
  const [typed, setTyped] = useState<Record<string, { value: string; abnormal: boolean }>>(() =>
    Object.fromEntries(items.flatMap((item) => item.results.map((row) => [row.id, { value: row.value ?? "", abnormal: row.flag === "ABNORMAL" }]))),
  );
  const set = (id: string, change: Partial<{ value: string; abnormal: boolean }>) =>
    setTyped((current) => ({ ...current, [id]: { ...current[id], ...change } }));
  const payload = JSON.stringify(Object.entries(typed).map(([id, row]) => ({ id, ...row })));
  const empty = Object.values(typed).filter((row) => row.value.trim() === "").length;

  return (
    <form action={action} onReset={keepValues} className="space-y-5">
      <input type="hidden" name="id" value={orderId} />
      <input type="hidden" name="results" value={payload} />
      {items.map((item) => (
        <section key={item.id} className="card overflow-x-auto p-5">
          <h3 className="font-medium">{item.name}</h3>
          {item.method && <p className="text-sm text-muted">{item.method}</p>}
          <table className="mt-3 w-full min-w-[36rem] text-left text-sm">
            <thead>
              <tr className="border-b border-line text-muted">
                <th className="py-2 pr-3 font-medium">Parameter</th>
                <th className="w-40 py-2 pr-3 font-medium">Result</th>
                <th className="py-2 pr-3 font-medium">Unit</th>
                <th className="py-2 pr-3 font-medium">Normal</th>
                <th className="py-2 font-medium">Flag</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {item.results.map((row) => {
                const entry = typed[row.id];
                const byRange = isNumber(entry.value) && Boolean(row.low || row.high);
                const flag = flagFor(entry.value, row, entry.abnormal);
                return (
                  <tr key={row.id}>
                    <td className="py-2 pr-3">{row.name}</td>
                    <td className="py-2 pr-3">
                      <input
                        className={`field h-9 ${flag ? "border-danger text-danger" : ""}`}
                        value={entry.value}
                        maxLength={60}
                        aria-label={`${item.name}: ${row.name}`}
                        onChange={(e) => set(row.id, { value: e.target.value })}
                      />
                    </td>
                    <td className="py-2 pr-3 text-muted">{row.unit}</td>
                    <td className="py-2 pr-3 text-muted">{rangeText(row)}</td>
                    <td className="py-2">
                      {byRange ? (
                        <span className={flag ? "font-semibold text-danger" : "text-muted"}>{flag ? FLAG_LABELS[flag] : "Normal"}</span>
                      ) : (
                        <label className="flex items-center gap-2 whitespace-nowrap">
                          <input type="checkbox" className="check" checked={entry.abnormal} onChange={(e) => set(row.id, { abnormal: e.target.checked })} />
                          Abnormal
                        </label>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </section>
      ))}
      <label className="label">
        Remarks (optional, printed on the report)
        <textarea name="remarks" rows={2} maxLength={1000} className="field" defaultValue={remarks} />
      </label>
      <FormMessage error={state?.error} success={state?.success} />
      <div className="flex flex-wrap gap-2">
        <button type="submit" name="finish" value="no" className="button-quiet" disabled={pending}>{pending ? "Saving…" : "Save results"}</button>
        <button
          type="submit"
          name="finish"
          value="yes"
          className="button"
          disabled={pending}
          onClick={(event) => {
            if (!window.confirm("Finish the report? The patient can then open it by link. You can still correct it later.")) event.preventDefault();
          }}
        >
          Finish report{empty > 0 ? ` (${empty} empty)` : ""}
        </button>
      </div>
    </form>
  );
}

/** A small form that asks for a reason, hidden until opened. */
export function ReasonAction({ orderId, kind }: { orderId: string; kind: "cancel" | "reopen" }) {
  const [state, action, pending] = useActionState(kind === "cancel" ? cancelOrder : reopenReport, undefined);
  const words = kind === "cancel"
    ? { open: "Cancel order", label: "Why is it cancelled?", submit: "Cancel order" }
    : { open: "Correct report", label: "What needs correcting?", submit: "Open for correction" };
  return (
    <details className="group">
      <summary className="button-quiet button-small cursor-pointer list-none">{words.open}</summary>
      <form action={action} onReset={keepValues} className="mt-3 space-y-3">
        <input type="hidden" name="id" value={orderId} />
        <label className="label">{words.label}<input name="reason" className="field" maxLength={200} autoComplete="off" required /></label>
        <FormMessage error={state?.error} success={state?.success} />
        <button type="submit" className={kind === "cancel" ? "button-quiet text-danger" : "button-quiet"} disabled={pending}>
          {pending ? "Saving…" : words.submit}
        </button>
      </form>
    </details>
  );
}

