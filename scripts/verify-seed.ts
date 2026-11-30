// CI check: after `SEED_PACK=<pack> tsx prisma/seed.ts`, the database must hold that pack's settings and data.
//   SEED_PACK=general npx tsx scripts/verify-seed.ts
import { PrismaClient } from "@prisma/client";
import { PACKS } from "../prisma/packs";

const db = new PrismaClient();
const MIN_PRODUCTS: Record<string, number> = { empty: 0, general: 12, electronics: 36 };

async function main() {
  const name = process.env.SEED_PACK || "general";
  const pack = PACKS[name];
  if (!pack) throw new Error(`unknown pack ${name}`);
  const setting = await db.setting.findUnique({ where: { key: "store" } });
  const stored = setting ? JSON.parse(setting.value) : null;
  const products = await db.product.count();
  const admins = await db.user.count({ where: { role: "ADMIN" } });
  const pages = await db.page.count({ where: { handle: { in: ["terms", "privacy", "returns"] } } });
  const problems = [
    !stored && "settings row missing",
    stored && (stored.storeName ?? null) !== (pack.settings.storeName ?? null) && `storeName ${stored.storeName} ≠ ${pack.settings.storeName}`,
    products < (MIN_PRODUCTS[name] ?? 0) && `only ${products} products`,
    admins < 1 && "no admin user",
    pages < (name === "electronics" ? 2 : 3) && `core pages missing (${pages})`,
  ].filter(Boolean);
  if (problems.length) throw new Error(`pack ${name}: ${problems.join("; ")}`);
  console.log(`pack ${name} OK: ${products} products, ${admins} admin(s), settings stored`);
}
main().catch((e) => { console.error(e.message); process.exitCode = 1; }).finally(() => db.$disconnect());
