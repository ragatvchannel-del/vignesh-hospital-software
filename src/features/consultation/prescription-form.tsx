"use client";

import { ExternalLink, MessageCircle, Plus, Trash2 } from "lucide-react";
import Link from "next/link";
import { useActionState, useState } from "react";
import { FormMessage } from "@/components/form-message";
import { whatsappLink } from "@/features/crm/rules";
import { savePrescription } from "./actions";
import { CopyLink } from "./copy-link";
import { DOSE_SUGGESTIONS, TIMING_OPTIONS, type RxItem } from "./rules";

const BLANK_ITEM: RxItem = { medicine: "", dose: "", timing: "After food", days: "", note: "" };

type Props = {
  appointmentId: string;
  initialItems: RxItem[];
  initialAdvice: string;
  initialReviewInDays: number | null;
  initialCode: string | null;
  siteOrigin: string;
  patientPhone: string;
  patientName: string;
  doctorName: string;
};

export function PrescriptionForm({
  appointmentId,
  initialItems,
  initialAdvice,
  initialReviewInDays,
  initialCode,
  siteOrigin,
  patientPhone,
  patientName,
  doctorName,
}: Props) {
  const [state, action, pending] = useActionState(savePrescription, undefined);
  const [items, setItems] = useState<RxItem[]>(initialItems.length > 0 ? initialItems : [{ ...BLANK_ITEM }]);
  const code = state?.code ?? initialCode;
  const rxPath = code ? `/rx/${code}` : null;
  const rxUrl = rxPath ? `${siteOrigin}${rxPath}` : null;

  function update(index: number, field: keyof RxItem, value: string) {
    setItems((prev) => prev.map((item, i) => (i === index ? { ...item, [field]: value } : item)));
  }

  function remove(index: number) {
    setItems((prev) => (prev.length === 1 ? [{ ...BLANK_ITEM }] : prev.filter((_, i) => i !== index)));
  }

  return (
    <form action={action} onReset={(event) => event.preventDefault()} className="card space-y-5 p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-lg font-medium">Prescription</h2>
          <p className="text-sm text-muted">Share the saved link with the patient to view or print.</p>
        </div>
        {rxPath && (
          <Link href={rxPath} target="_blank" className="button-quiet button-small">
            <ExternalLink size={15} aria-hidden />Open Rx
          </Link>
        )}
      </div>

      <input type="hidden" name="appointmentId" value={appointmentId} />
      <input type="hidden" name="items" value={JSON.stringify(items)} />

      <datalist id="rx-dose-suggestions">
        {DOSE_SUGGESTIONS.map((s) => (
          <option key={s} value={s} />
        ))}
      </datalist>

      <div className="space-y-3">
        {items.map((item, index) => (
          <div key={index} className="grid gap-3 rounded-md border border-line p-3 sm:grid-cols-[minmax(0,1.6fr)_7rem_9.5rem_6rem_auto]">
            <label className="label text-xs">
              Medicine
              <input
                className="field mt-1"
                value={item.medicine}
                onChange={(e) => update(index, "medicine", e.target.value)}
                placeholder="e.g. Paracetamol 500mg"
                maxLength={120}
              />
            </label>
            <label className="label text-xs">
              Dose
              <input
                list="rx-dose-suggestions"
                className="field mt-1"
                value={item.dose}
                onChange={(e) => update(index, "dose", e.target.value)}
                placeholder="1-0-1"
                maxLength={60}
              />
            </label>
            <label className="label text-xs">
              Timing
              <select
                className="field mt-1"
                value={item.timing}
                onChange={(e) => update(index, "timing", e.target.value)}
              >
                {TIMING_OPTIONS.map((opt) => (
                  <option key={opt} value={opt}>{opt}</option>
                ))}
              </select>
            </label>
            <label className="label text-xs">
              Days
              <input
                className="field mt-1"
                value={item.days}
                onChange={(e) => update(index, "days", e.target.value)}
                placeholder="5"
                maxLength={40}
              />
            </label>
            <div className="flex items-end">
              <button
                type="button"
                onClick={() => remove(index)}
                className="button-quiet h-10 px-2.5 text-muted hover:text-danger"
                aria-label={`Remove medicine ${index + 1}`}
              >
                <Trash2 size={16} aria-hidden />
              </button>
            </div>
            <label className="label text-xs sm:col-span-5">
              Note (optional)
              <input
                className="field mt-1"
                value={item.note}
                onChange={(e) => update(index, "note", e.target.value)}
                placeholder="e.g. Take with warm water"
                maxLength={160}
              />
            </label>
          </div>
        ))}
      </div>

      <button type="button" onClick={() => setItems((prev) => [...prev, { ...BLANK_ITEM }])} className="button-quiet button-small">
        <Plus size={15} aria-hidden />Add medicine
      </button>

      <div className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_10rem]">
        <label className="label">
          Advice (optional)
          <textarea name="advice" rows={3} className="field" defaultValue={initialAdvice} maxLength={2000} />
        </label>
        <label className="label">
          Review after (days)
          <input
            name="reviewInDays"
            type="number"
            min={1}
            max={365}
            className="field"
            defaultValue={initialReviewInDays ?? ""}
            placeholder="e.g. 7"
          />
        </label>
      </div>

      <FormMessage error={state?.error} success={state?.success} />

      <div className="flex flex-wrap items-center gap-2">
        <button type="submit" className="button" disabled={pending}>{pending ? "Saving…" : "Save prescription"}</button>
        {rxUrl && (
          <>
            <CopyLink url={rxUrl} label="Copy Rx link" />
            <a
              href={whatsappLink(
                patientPhone,
                `Dear ${patientName}, here is your prescription from ${doctorName}: ${rxUrl}`,
              )}
              target="_blank"
              rel="noreferrer"
              className="button-quiet border-[#25D366]/40 text-[#128C7E] hover:border-[#25D366]"
            >
              <MessageCircle size={16} aria-hidden />Send on WhatsApp
            </a>
          </>
        )}
      </div>
    </form>
  );
}
