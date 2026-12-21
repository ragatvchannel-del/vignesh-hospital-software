import "server-only";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@/generated/prisma/client";

function createClient() {
  return new PrismaClient({
    adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }),
  });
}

// Reuse one client when the dev server reloads code, but not after the tables
// change: a client made from the old schema does not know the new ones.
const store = globalThis as unknown as {
  db?: { client: ReturnType<typeof createClient>; madeFrom: typeof PrismaClient };
};

function getClient() {
  if (store.db?.madeFrom === PrismaClient) return store.db.client;
  void store.db?.client?.$disconnect();
  const client = createClient();
  if (process.env.NODE_ENV !== "production") store.db = { client, madeFrom: PrismaClient };
  return client;
}

export const db = getClient();
