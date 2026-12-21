import "server-only";
import { headers } from "next/headers";

/**
 * This site's address as the visitor reached it, such as
 * https://care.vigneshhospital.in, for links sent to patients.
 * Set SITE_URL in .env once the site has its public address.
 */
export async function siteUrl() {
  if (process.env.SITE_URL) return process.env.SITE_URL.replace(/\/+$/, "");
  const list = await headers();
  const host = list.get("x-forwarded-host") ?? list.get("host") ?? "localhost:3000";
  const proto = list.get("x-forwarded-proto") ?? (host.startsWith("localhost") ? "http" : "https");
  return `${proto}://${host}`;
}
