import { getSettings } from "@/features/billing/queries";
import { calendarFile, visitDetailsByJoinCode } from "@/features/consultation/save-link";
import { siteUrl } from "@/lib/site";

/** The visit as a calendar file, for iPhone and other calendar apps. */
export async function GET(_: Request, { params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  if (!/^[\w-]{20,40}$/.test(code)) return new Response("Not found", { status: 404 });
  const settings = await getSettings();
  const found = await visitDetailsByJoinCode(code, await siteUrl(), settings.name);
  if (!found) return new Response("Not found", { status: 404 });
  return new Response(calendarFile(found.details, found.id), {
    headers: {
      "Content-Type": "text/calendar; charset=utf-8",
      "Content-Disposition": 'attachment; filename="online-consultation.ics"',
      "Cache-Control": "no-store",
      "X-Robots-Tag": "noindex",
    },
  });
}
