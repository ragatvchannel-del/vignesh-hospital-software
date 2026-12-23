import "server-only";

/** Who patient emails come from. EMAIL_FROM in .env can change it. */
const DEFAULT_FROM = "Vignesh Hospital <appointments@vigneshhospitals.com>";

/** Emails can be sent once RESEND_API_KEY is in .env. */
export const emailReady = () => Boolean(process.env.RESEND_API_KEY);

/** A sensible email address check; the mail server has the final word. */
export const isEmail = (value: string) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(value) && value.length <= 200;

type Email = {
  to: string;
  subject: string;
  html: string;
  text: string;
  replyTo?: string | null;
  /** The same key never sends twice, even if the call is repeated. */
  idempotencyKey?: string;
};

/** Sends one email through Resend. Throws with Resend's reason if it is refused. */
export async function sendEmail(email: Email) {
  const key = process.env.RESEND_API_KEY;
  if (!key) throw new Error("RESEND_API_KEY is not set.");
  const response = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${key}`,
      "Content-Type": "application/json",
      ...(email.idempotencyKey && { "Idempotency-Key": email.idempotencyKey }),
    },
    body: JSON.stringify({
      from: process.env.EMAIL_FROM || DEFAULT_FROM,
      to: [email.to],
      subject: email.subject,
      html: email.html,
      text: email.text,
      ...(email.replyTo && { reply_to: email.replyTo }),
    }),
    signal: AbortSignal.timeout(15_000),
  });
  const body = (await response.json().catch(() => ({}))) as { id?: string; message?: string };
  if (!response.ok) throw new Error(body.message || `Resend answered ${response.status}.`);
  console.info(`Email sent: ${email.idempotencyKey ?? "no key"} (Resend id ${body.id ?? "unknown"})`);
  return body.id ?? null;
}
