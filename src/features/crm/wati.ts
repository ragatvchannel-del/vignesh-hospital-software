import "server-only";
import type { AutoMessageKind } from "@/generated/prisma/enums";
import { addDays, formatDay, today } from "@/lib/dates";
import { siteUrl } from "@/lib/site";
import { hospitalValues } from "./queries";
import { TEMPLATES } from "./rules";

/**
 * WhatsApp messages that go out by themselves, through Wati (wati.io), a paid
 * service. WhatsApp only delivers wording it has approved, so the text lives
 * in Wati as a template and this app sends the template's name and values.
 * https://docs.wati.io/reference/post_api-ext-v3-messagetemplates-send
 */
const DEFAULT_URL = "https://live-mt-server.wati.io";

export const watiReady = () => Boolean(process.env.WATI_API_TOKEN);
/** The timed runs also need a password shared with the scheduler. */
export const timerReady = () => Boolean(process.env.CRON_SECRET);

export const AUTO_TEMPLATES = { REMINDER: TEMPLATES.APPOINTMENT_REMINDER, FEEDBACK: TEMPLATES.FEEDBACK } as const;

/** The wording to submit in Wati, which writes its fields as {{name}}. */
export const watiWording = (kind: AutoMessageKind) => AUTO_TEMPLATES[kind].body.replace(/\{(\w+)\}/g, "{{$1}}");

export type WatiResult = { status: "ACCEPTED" } | { status: "FAILED" | "SENDING"; error: string };

type Reply = { success?: boolean; error?: unknown; message?: unknown; recipients?: { errors?: unknown[] | null }[] };

const words = (value: unknown) => (typeof value === "string" ? value : value ? JSON.stringify(value) : "").slice(0, 300);

/** Sends one template. "SENDING" means no clear answer came, so it may or may not have gone. */
export async function sendWati({ template, phone, values, reference }: { template: string; phone: string; values: Record<string, string>; reference: string }): Promise<WatiResult> {
  const base = (process.env.WATI_API_URL || DEFAULT_URL).replace(/\/+$/, "");
  const token = (process.env.WATI_API_TOKEN ?? "").replace(/^Bearer\s+/i, "");
  let response: Response;
  try {
    response = await fetch(`${base}/api/ext/v3/messageTemplates/send`, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        template_name: template,
        broadcast_name: `${template}_${today()}`,
        recipients: [{ phone_number: `91${phone}`, local_message_id: reference, custom_params: Object.entries(values).map(([name, value]) => ({ name, value })) }],
      }),
      signal: AbortSignal.timeout(8_000),
    });
  } catch {
    return { status: "SENDING", error: "Wati did not answer, so the message may or may not have gone." };
  }
  const reply = (await response.json().catch(() => null)) as Reply | null;
  if (response.status >= 500) return { status: "SENDING", error: `Wati had a problem (${response.status}), so the message may or may not have gone.` };
  if (response.status === 401 || response.status === 403) return { status: "FAILED", error: "Wati refused the key. Check WATI_API_TOKEN and WATI_API_URL." };
  // A refused message can still come back as 200, with the reason inside.
  const problem = words(reply?.recipients?.flatMap((row) => row.errors ?? [])[0]) || words(reply?.error) || (response.ok ? "" : words(reply?.message));
  if (!response.ok || problem || !reply?.success) return { status: "FAILED", error: problem || `Wati answered ${response.status} without accepting the message.` };
  return { status: "ACCEPTED" };
}

/** Only the fields the wording uses. */
export function templateValues(kind: AutoMessageKind, values: Record<string, string>) {
  return Object.fromEntries([...AUTO_TEMPLATES[kind].body.matchAll(/\{(\w+)\}/g)].map(([, key]) => [key, values[key] ?? ""]));
}

export async function sampleTemplate(kind: AutoMessageKind) {
  return templateValues(kind, {
    ...(await hospitalValues()), name: "Test Patient", doctor: "Dr. Test", token: "1", session: "morning",
    date: formatDay(addDays(today(), 1), { weekday: "long", day: "numeric", month: "long" }),
    link: `${await siteUrl()}/contact`,
  });
}
