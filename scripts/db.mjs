// Runs the project's own PostgreSQL for development, so nothing has to be
// installed on the PC. Usage: node scripts/db.mjs start | dev | stop | setup
import "dotenv/config";
import { spawnSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { existsSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import dotenv from "dotenv";
import pg from "pg";

const root = path.resolve(import.meta.dirname, "..");
const dataDir = path.join(root, ".data", "postgres");
const logFile = path.join(root, ".data", "postgres.log");
const envFile = path.join(root, ".env");

async function binaries() {
  const platform = { win32: "windows", darwin: "darwin", linux: "linux" }[process.platform];
  return import(`@embedded-postgres/${platform}-${process.arch}`);
}

function run(command, args, options = {}) {
  const result = spawnSync(command, args, { cwd: root, stdio: "inherit", ...options });
  if (result.error) throw result.error;
  if (result.status !== 0) throw new Error(`${path.basename(command)} failed (code ${result.status})`);
}

function databaseUrl() {
  if (!process.env.DATABASE_URL) throw new Error('No DATABASE_URL found. Run "npm run setup" first.');
  return new URL(process.env.DATABASE_URL);
}

async function start() {
  const url = databaseUrl();
  // A hospital or cloud server runs its own PostgreSQL; leave that alone.
  if (!["localhost", "127.0.0.1"].includes(url.hostname) || !existsSync(dataDir)) return;
  const { pg_ctl } = await binaries();
  const running = spawnSync(pg_ctl, ["status", "-D", dataDir], { stdio: "ignore" }).status === 0;
  if (running) return;
  run(pg_ctl, ["start", "-w", "-D", dataDir, "-l", logFile, "-o", `-p ${url.port || 5432}`], { stdio: "ignore" });
  console.log("Database started.");
}

const prisma = path.join(root, "node_modules", "prisma", "build", "index.js");

// Before "npm run dev": start the database and bring it up to the current
// schema, so new migrations never leave the app querying missing tables.
async function dev() {
  await start();
  const quiet = { stdio: ["ignore", "ignore", "inherit"] };
  run(process.execPath, [prisma, "generate"], quiet);
  run(process.execPath, [prisma, "migrate", "deploy"], quiet);
  console.log("Database is up to date.");
}

async function stop() {
  const { pg_ctl } = await binaries();
  run(pg_ctl, ["stop", "-m", "fast", "-D", dataDir]);
}

async function setup() {
  if (!existsSync(envFile)) {
    if (existsSync(dataDir)) throw new Error("A database exists but .env is missing. Restore .env to keep your data.");
    const password = randomBytes(18).toString("hex");
    writeFileSync(envFile, `DATABASE_URL="postgresql://postgres:${password}@localhost:5433/hospital"\n`);
    dotenv.config({ path: envFile, override: true });
  }
  const url = databaseUrl();

  if (!existsSync(dataDir)) {
    const { initdb } = await binaries();
    mkdirSync(path.dirname(dataDir), { recursive: true });
    const passwordFile = path.join(root, ".data", "initdb-password");
    writeFileSync(passwordFile, decodeURIComponent(url.password));
    try {
      run(initdb, [
        "-D", dataDir, "-U", url.username, "-E", "UTF8", "--locale=C",
        "--auth=scram-sha-256", `--pwfile=${passwordFile}`,
      ], { stdio: ["ignore", "ignore", "inherit"] });
    } finally {
      rmSync(passwordFile, { force: true });
    }
  }
  await start();

  const name = url.pathname.slice(1);
  const adminUrl = new URL(url);
  adminUrl.pathname = "/postgres";
  const client = new pg.Client({ connectionString: adminUrl.href });
  await client.connect();
  const found = await client.query("SELECT 1 FROM pg_database WHERE datname = $1", [name]);
  if (found.rowCount === 0) await client.query(`CREATE DATABASE ${client.escapeIdentifier(name)}`);
  await client.end();

  run(process.execPath, [prisma, "generate"]);
  run(process.execPath, [prisma, "migrate", "deploy"]);
  run(process.execPath, [prisma, "db", "seed"]);
}

const command = { start, dev, stop, setup }[process.argv[2]];
if (!command) {
  console.error("Usage: node scripts/db.mjs start | dev | stop | setup");
  process.exit(1);
}
try {
  await command();
} catch (error) {
  console.error(error.message);
  process.exit(1);
}
