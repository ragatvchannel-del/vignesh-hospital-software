import "server-only";
import { connection } from "next/server";
import { getSettings } from "@/features/billing/queries";

/** The hospital's details, read fresh on every visit so a change in Bill settings shows at once. */
export async function hospitalDetails() {
  await connection();
  const { name, address, phone, email, upiId } = await getSettings();
  return { name, address, phone, email, upiId };
}
