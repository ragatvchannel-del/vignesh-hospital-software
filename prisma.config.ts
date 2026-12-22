import "dotenv/config";
import { defineConfig } from "prisma/config";

export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: { path: "prisma/migrations", seed: "node --import tsx prisma/seed.ts" },
  // Migrations need a direct (session) connection; a hosted database's pooled
  // address, used by the running app, goes in DATABASE_URL and this in DIRECT_URL.
  datasource: { url: process.env.DIRECT_URL || process.env.DATABASE_URL || "" },
});
