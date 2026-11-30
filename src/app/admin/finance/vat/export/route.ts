import { getUser } from "@/lib/auth";
import { hasPermission } from "@/lib/permissions";
import { csvResponse } from "@/lib/ledgerReports";
import { fromMinor } from "@/lib/money";
import { vatReport } from "@/lib/taxReports";
import { vatPeriod } from "../period";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const user = await getUser();
  if (!user || !hasPermission(user, "sellers")) return new Response("Forbidden", { status: 403 });
  const u = new URL(req.url);
  const p = vatPeriod({ from: u.searchParams.get("from") ?? undefined, to: u.searchParams.get("to") ?? undefined });
  const r = await vatReport(p.start, p.end);
  const d = fromMinor;
  return csvResponse(`vat-${p.from}-${p.to}.csv`, [
    ["VAT summary", `${p.from} to ${p.to}`, "Supports, does not replace, the FTA VAT return"],
    [],
    ["Section", "Line", "Net (AED)", "VAT (AED)"],
    ...r.emirates.map(([e, a]) => ["Standard-rated supplies by emirate", e, d(a.net), d(a.vat)]),
    ["Standard-rated supplies by emirate", "Total", d(r.standard.net), d(r.standard.vat)],
    ["Platform sales (own goods, Care+, delivery, fees)", "", d(r.platformSales.net), d(r.platformSales.vat)],
    ["Commission — resident sellers (5%)", "", d(r.commissionResident.net), d(r.commissionResident.vat)],
    ["Commission — non-resident sellers (zero-rated)", "", d(r.commissionZero.net), 0],
    ["Credit-note adjustments (included above)", "", d(r.credits.net), d(r.credits.vat)],
    ["For information: sales as agent — VAT-registered sellers", "", d(r.agentRegistered.net), d(r.agentRegistered.vat)],
    ["For information: sales as agent — non-registered sellers", "", d(r.agentUnregistered.net), d(r.agentUnregistered.vat)],
  ]);
}
