// Prints the migration state of DATABASE_URL, used by deploy/deploy.sh:
//   "empty"     no tables yet (fresh install)        → prisma migrate deploy
//   "unmanaged" tables exist but no _prisma_migrations (created by the old `prisma db push`) → baseline 0_init first
//   "managed"   already on versioned migrations      → prisma migrate deploy
import { PrismaClient } from "@prisma/client";

const db = new PrismaClient();
async function main() {
  const rows = await db.$queryRawUnsafe<{ name: string }[]>(`SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'`);
  const names = rows.map((r) => r.name);
  if (names.includes("_prisma_migrations")) console.log("managed");
  else if (names.length === 0) console.log("empty");
  else console.log("unmanaged");
}
main().catch((e) => { console.error(e.message); process.exitCode = 1; }).finally(() => db.$disconnect());
