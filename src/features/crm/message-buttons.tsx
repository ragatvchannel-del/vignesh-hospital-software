"use client";

import { MessageCircle, MessageSquareText, Phone } from "lucide-react";
import { startTransition } from "react";
import { logMessage } from "./actions";
import { callLink, smsLink, whatsappLink } from "./rules";

type Log = { enquiryId?: string; patientId?: string; appointmentId?: string; billId?: string };

/**
 * Opens WhatsApp or the SMS app with the message written, and records that it
 * was sent. No paid service is needed: the message goes from the hospital's
 * own phone or WhatsApp.
 */
export function MessageButtons({ phone, text, log, compact = false }: { phone: string; text: string; log: Log; compact?: boolean }) {
  // The message is the point; a failed note in the history must not get in its way.
  const record = (kind: "WHATSAPP" | "SMS") => startTransition(() => logMessage({ kind, text, ...log }).catch(() => undefined));
  const size = compact ? "button-small" : "";
  return (
    <div className="flex flex-wrap gap-2">
      <a
        href={whatsappLink(phone, text)}
        target="_blank"
        rel="noreferrer"
        onClick={() => record("WHATSAPP")}
        className={`button-quiet ${size} border-[#25D366]/40 text-[#128C7E] hover:border-[#25D366]`}
      >
        <MessageCircle size={16} aria-hidden />WhatsApp
      </a>
      <a href={smsLink(phone, text)} onClick={() => record("SMS")} className={`button-quiet ${size}`}>
        <MessageSquareText size={16} aria-hidden />SMS
      </a>
      <a href={callLink(phone)} className={`button-quiet ${size}`} aria-label={`Call ${phone}`}>
        <Phone size={16} aria-hidden />Call
      </a>
    </div>
  );
}
