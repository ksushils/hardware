import { db } from "@/lib/db";
import { getUser } from "@/lib/auth";
import { hasPermission } from "@/lib/permissions";
import { EINVOICE_KINDS, exportEinvoice } from "@/lib/einvoice";

export const dynamic = "force-dynamic";

// One document as PINT-AE-style UBL XML (validate with your ASP). Marks the document EXPORTED.
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await getUser();
  if (!user || !(hasPermission(user, "sellers") || hasPermission(user, "orders"))) return new Response("Forbidden", { status: 403 });
  const { id } = await params;
  const doc = await db.taxDocument.findUnique({ where: { id } });
  if (!doc || !EINVOICE_KINDS.includes(doc.kind)) return new Response("Not found", { status: 404 });
  return new Response(await exportEinvoice(doc), { headers: { "Content-Type": "application/xml; charset=utf-8", "Content-Disposition": `attachment; filename="${doc.number}.xml"`, "Cache-Control": "private, no-store" } });
}
