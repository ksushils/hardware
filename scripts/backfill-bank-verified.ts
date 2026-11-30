// Idempotent: run by deploy.sh. Payout batches only include sellers whose bank details staff have verified.
// Sellers who already had an IBAN before this control existed were being paid to it, so mark those as verified
// once (bankVerifiedAt = now) — otherwise every existing seller would drop out of the next payout run.
import { PrismaClient } from "@prisma/client";
const db = new PrismaClient();
async function main() {
  const marker = await db.setting.findUnique({ where: { key: "backfill:bankVerified" } });
  if (marker) return console.log("backfill-bank-verified: already done");
  const r = await db.seller.updateMany({ where: { iban: { not: null }, bankVerifiedAt: null, pendingBankAt: null }, data: { bankVerifiedAt: new Date() } });
  await db.setting.create({ data: { key: "backfill:bankVerified", value: new Date().toISOString() } });
  console.log(`backfill-bank-verified: ${r.count} existing seller IBAN(s) marked verified`);
}
main().finally(() => db.$disconnect());
