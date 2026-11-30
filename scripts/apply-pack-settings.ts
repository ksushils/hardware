// Applies a starter pack's SETTINGS (brand, colours, modules, wording, menus…) to an existing marketplace WITHOUT
// touching its data. Existing settings not mentioned by the pack are kept.
//   SEED_PACK=electronics npx tsx scripts/apply-pack-settings.ts
import { PrismaClient } from "@prisma/client";
import { PACKS } from "../prisma/packs";

const db = new PrismaClient();

function merge(base: unknown, over: unknown): unknown {
  if (!over || typeof over !== "object" || Array.isArray(over)) return over ?? base;
  const out: Record<string, unknown> = { ...((base && typeof base === "object" && !Array.isArray(base) ? base : {}) as Record<string, unknown>) };
  for (const [k, v] of Object.entries(over as Record<string, unknown>)) out[k] = merge(out[k], v);
  return out;
}

async function main() {
  const name = process.env.SEED_PACK || "";
  const pack = PACKS[name];
  if (!pack) throw new Error(`Set SEED_PACK to one of: ${Object.keys(PACKS).join(", ")}`);
  const row = await db.setting.findUnique({ where: { key: "store" } });
  const current = row ? JSON.parse(row.value) : {};
  const next = merge(current, pack.settings);
  await db.setting.upsert({ where: { key: "store" }, update: { value: JSON.stringify(next) }, create: { key: "store", value: JSON.stringify(next) } });
  console.log(`Applied "${pack.name}" settings (${Object.keys(pack.settings).join(", ") || "none"}). Catalogue and orders untouched.`);
}
main().catch((e) => { console.error(e.message); process.exitCode = 1; }).finally(() => db.$disconnect());
