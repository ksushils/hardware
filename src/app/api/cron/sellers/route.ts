import { NextResponse } from "next/server";
import { timingSafeEqual } from "node:crypto";
import { remindLicences } from "@/lib/kyc";
import { runPayoutSchedule } from "@/lib/payouts";

export const dynamic = "force-dynamic";

// Run once a day (UAE morning), e.g. crontab:
//   10 5 * * * curl -fsS -H "Authorization: Bearer $CRON_SECRET" https://your-domain/api/cron/sellers
// 1. Trade licence reminders (and optional auto-pause on expiry).
// 2. On payout days, drafts the payout batch for staff to approve. Idempotent: one scheduled batch per day.
function authorized(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret) return false;
  const given = Buffer.from(req.headers.get("authorization") ?? "");
  const expected = Buffer.from(`Bearer ${secret}`);
  return given.length === expected.length && timingSafeEqual(given, expected);
}

async function run(req: Request) {
  if (!authorized(req)) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const licences = await remindLicences();
  const payouts = await runPayoutSchedule();
  return NextResponse.json({ licences, payouts });
}
export const GET = run;
export const POST = run;
