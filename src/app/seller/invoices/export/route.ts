import { db } from "@/lib/db";
import { getSellerForUser } from "@/lib/sellerAuth";
import { csvResponse } from "@/lib/ledgerReports";
import { DOC_CSV_HEADER, documentCsvRows } from "@/lib/taxReports";

export const dynamic = "force-dynamic";

// The seller's own tax documents as CSV (formula-safe cells).
export async function GET(req: Request) {
  const { seller } = await getSellerForUser();
  if (!seller || seller.status !== "APPROVED") return new Response("Forbidden", { status: 403 });
  const tab = new URL(req.url).searchParams.get("tab") === "commission" ? "commission" : "sales";
  const docs = await db.taxDocument.findMany({
    where: { supplierId: seller.id, kind: { in: tab === "sales" ? ["SALES_INVOICE", "CREDIT_NOTE"] : ["COMMISSION_INVOICE", "COMMISSION_CREDIT"] } },
    orderBy: { issuedAt: "asc" },
  });
  return csvResponse(`${seller.slug}-${tab}-invoices.csv`, [DOC_CSV_HEADER, ...(await documentCsvRows(docs))]);
}
