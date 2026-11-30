import { NextResponse } from "next/server";
import { timingSafeEqual } from "node:crypto";
import { issueCommissionInvoices, previousMonth } from "@/lib/taxDocuments";
import { getSettings } from "@/lib/settings";

export const dynamic = "force-dynamic";

// Run on the 1st of each month (UAE time), e.g. crontab:
//   15 0 1 * * curl -fsS -H "Authorization: Bearer $CRON_SECRET" https://your-domain/api/cron/invoices
// Issues last month's commission invoices to sellers. Idempotent: running it twice issues nothing new.
function authorized(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret) return false;
  const given = Buffer.from(req.headers.get("authorization") ?? "");
  const expected = Buffer.from(`Bearer ${secret}`);
  return given.length === expected.length && timingSafeEqual(given, expected);
}

async function run(req: Request) {
  if (!authorized(req)) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const s = await getSettings();
  if (s.tax.commissionInvoicing !== "MONTHLY") return NextResponse.json({ skipped: "Commission is invoiced per order" });
  const { start, end } = previousMonth();
  const docs = await issueCommissionInvoices({ periodStart: start, periodEnd: end });
  return NextResponse.json({ periodStart: start, periodEnd: end, issued: docs.map((d) => d.number) });
}
export const GET = run;
export const POST = run;
