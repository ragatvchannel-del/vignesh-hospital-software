import { CalendarPlus, Download, MessageCircle } from "lucide-react";
import Link from "next/link";
import { CopyLink } from "./copy-link";
import { googleCalendarUrl, timeLabel, type VisitDetails, whatsappText } from "./save-link";

/**
 * Lets the patient keep their video call link: most book hours or days ahead
 * and come back to it at their time.
 */
export function SaveLinkCard({ visit, calendarHref, reference }: { visit: VisitDetails; calendarHref: string; reference: string }) {
  return (
    <div className="space-y-3 rounded-lg border border-line p-4">
      <div>
        <p className="font-medium">Save your video call link</p>
        <p className="mt-0.5 text-sm text-muted">
          Your time: {timeLabel(visit.time)}. Keep this link and open it then. It works until your consultation is over.
        </p>
      </div>
      <p className="rounded-lg bg-canvas px-3 py-2 text-xs break-all">{visit.joinUrl}</p>
      <div className="grid gap-2 sm:grid-cols-2">
        <CopyLink url={visit.joinUrl} label="Copy link" />
        <a href={`https://wa.me/?text=${encodeURIComponent(whatsappText(visit, reference))}`} target="_blank" rel="noreferrer" className="button-quiet">
          <MessageCircle size={16} aria-hidden />Send to my WhatsApp
        </a>
        <a href={googleCalendarUrl(visit)} target="_blank" rel="noreferrer" className="button-quiet">
          <CalendarPlus size={16} aria-hidden />Add to Google Calendar
        </a>
        <a href={calendarHref} className="button-quiet" download>
          <Download size={16} aria-hidden />Other calendar (iPhone)
        </a>
      </div>
      <p className="text-xs text-muted">
        Lost the link later? Open <Link href="/customer-booking/find" className="link">Find my booking</Link> and enter your mobile number and reference <strong>{reference}</strong>.
      </p>
    </div>
  );
}
