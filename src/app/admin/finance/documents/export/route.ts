import { db } from "@/lib/db";
import { getUser } from "@/lib/auth";
import { hasPermission } from "@/lib/permissions";
import { csvResponse } from "@/lib/ledgerReports";
import { DOC_CSV_HEADER, documentCsvRows, documentWhere, type DocFilters } from "@/lib/taxReports";
import { EINVOICE_KINDS, exportEinvoice } from "@/lib/einvoice";
import { zipFiles } from "@/lib/zip";

export const dynamic = "force-dynamic";

// CSV of tax documents (formula-safe), or ?format=xml for a ZIP of PINT-AE-style XML for the filtered B2B (commission) documents.
export async function GET(req: Request) {
  const user = await getUser();
  if (!user || !hasPermission(user, "sellers")) return new Response("Forbidden", { status: 403 });
  const u = new URL(req.url);
  const f: DocFilters = Object.fromEntries(["kind", "from", "to", "q", "seller", "einvoice"].map((k) => [k, u.searchParams.get(k) || undefined]));
  const where = documentWhere(f);
  if (u.searchParams.get("format") === "xml") {
    const docs = await db.taxDocument.findMany({ where: { AND: [where, { kind: { in: EINVOICE_KINDS } }] }, orderBy: { number: "asc" }, take: 2000 });
    if (!docs.length) return new Response("No commission documents match these filters.", { status: 404 });
    const files = [];
    for (const d of docs) files.push({ name: `${d.number}.xml`, data: await exportEinvoice(d) });
    return new Response(new Uint8Array(zipFiles(files)), { headers: { "Content-Type": "application/zip", "Content-Disposition": `attachment; filename="einvoices-${f.from ?? "all"}-${f.to ?? "now"}.zip"`, "Cache-Control": "private, no-store" } });
  }
  const docs = await db.taxDocument.findMany({ where, orderBy: { issuedAt: "asc" }, take: 20000 });
  return csvResponse("tax-documents.csv", [DOC_CSV_HEADER, ...(await documentCsvRows(docs))]);
}
