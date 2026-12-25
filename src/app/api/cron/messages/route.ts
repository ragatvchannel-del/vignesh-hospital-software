import { timingSafeEqual } from "node:crypto";
import { runAutoMessages } from "@/features/crm/auto-messages";

/** Called every 15 minutes by netlify/functions/auto-messages.mts, with the shared password. */
export async function POST(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret) return new Response("Not set up", { status: 503 });
  const expected = Buffer.from(`Bearer ${secret}`);
  const given = Buffer.from(request.headers.get("authorization") ?? "");
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) return new Response("Not allowed", { status: 401 });
  return Response.json(await runAutoMessages());
}
