import { execSync } from "node:child_process";
import { mkdirSync, rmSync } from "node:fs";
import path from "node:path";

// Creates a fresh, isolated SQLite database for the test run (never touches dev.db / prod data).
// Built with the committed migrations (not db push), so every test run also proves the migrations apply cleanly.
export default function setup() {
  const dir = path.join(process.cwd(), "tests", ".tmp");
  rmSync(dir, { recursive: true, force: true });
  mkdirSync(dir, { recursive: true });
  const url = `file:${path.join(dir, "test.db")}`;
  process.env.DATABASE_URL = url;
  execSync("npx prisma migrate deploy", { stdio: "pipe", env: { ...process.env, DATABASE_URL: url } });
  return () => rmSync(dir, { recursive: true, force: true });
}
