import "server-only";
import { addDays } from "@/lib/dates";

// Daily (daily.co) runs the video calls. Keys come from .env: DAILY_API_KEY and DAILY_DOMAIN.
const API = "https://api.daily.co/v1";

export const videoReady = () => Boolean(process.env.DAILY_API_KEY && process.env.DAILY_DOMAIN);

async function call<T>(path: string, init: RequestInit = {}): Promise<{ ok: true; data: T } | { ok: false; status: number; info: string }> {
  const response = await fetch(`${API}${path}`, {
    ...init,
    headers: { Authorization: `Bearer ${process.env.DAILY_API_KEY}`, "Content-Type": "application/json", ...init.headers },
    cache: "no-store",
  });
  const body = await response.json().catch(() => ({}));
  if (response.ok) return { ok: true, data: body as T };
  return { ok: false, status: response.status, info: String(body.info ?? body.error ?? response.statusText) };
}

/** Calls close at 2 am after the appointment day, India time. */
const closesAt = (day: string) => Math.floor(new Date(`${addDays(day, 1)}T02:00:00+05:30`).getTime() / 1000);

/** The private room for one appointment, made the first time someone joins. */
export async function ensureRoom(appointmentId: string, day: string) {
  const name = `vh-${appointmentId}`;
  const made = await call<{ name: string }>("/rooms", {
    method: "POST",
    body: JSON.stringify({
      name,
      privacy: "private",
      properties: {
        exp: closesAt(day), eject_at_room_exp: true, enable_prejoin_ui: true,
        enable_chat: true, enable_screenshare: true, max_participants: 4, lang: "en",
      },
    }),
  });
  if (made.ok) return name;
  const found = await call<{ name: string }>(`/rooms/${name}`);
  if (found.ok) return name;
  throw new Error(`The video room could not be made (${made.status}: ${made.info}).`);
}

/** A link into the room for one person. Doctors are owners and can remove people. */
export async function joinUrl(room: string, day: string, person: { name: string; doctor: boolean }) {
  const token = await call<{ token: string }>("/meeting-tokens", {
    method: "POST",
    body: JSON.stringify({
      properties: {
        room_name: room, user_name: person.name.slice(0, 60), is_owner: person.doctor,
        exp: closesAt(day), eject_at_token_exp: true,
      },
    }),
  });
  if (!token.ok) throw new Error(`The call could not be opened (${token.status}: ${token.info}).`);
  return `https://${process.env.DAILY_DOMAIN}.daily.co/${room}?t=${token.data.token}`;
}
