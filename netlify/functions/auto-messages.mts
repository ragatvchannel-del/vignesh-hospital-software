/**
 * Netlify's timer for automatic WhatsApp messages: every 15 minutes in the
 * day (03:00 to 13:59 UTC is 8:30 am to 7:29 pm in India). The app itself
 * decides what is due. Does nothing until CRON_SECRET and SITE_URL are set.
 */
export default async function autoMessages() {
  const { CRON_SECRET, SITE_URL } = process.env;
  if (!CRON_SECRET || !SITE_URL) return;
  const response = await fetch(`${SITE_URL.replace(/\/+$/, "")}/api/cron/messages`, {
    method: "POST",
    headers: { Authorization: `Bearer ${CRON_SECRET}` },
    signal: AbortSignal.timeout(28_000),
  });
  console.info(`Automatic messages: ${response.status} ${(await response.text()).slice(0, 200)}`);
}

export const config = { schedule: "*/15 3-13 * * *" };
