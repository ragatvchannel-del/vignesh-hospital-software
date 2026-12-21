import "dotenv/config";
import { randomBytes } from "node:crypto";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../src/generated/prisma/client";
import { hashPassword } from "../src/lib/password";

const db = new PrismaClient({
  adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }),
});

async function main() {
  if ((await db.user.count({ where: { role: "ADMIN" } })) > 0) {
    console.log("An admin account already exists. Nothing to add.");
    return;
  }
  const password = randomBytes(6).toString("hex");
  await db.user.create({
    data: {
      username: "admin",
      name: "Administrator",
      role: "ADMIN",
      passwordHash: await hashPassword(password),
    },
  });
  console.log(`\nAdmin account created\n  Username: admin\n  Password: ${password}`);
  console.log("You will choose a new password at first sign-in.\n");
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => db.$disconnect());
