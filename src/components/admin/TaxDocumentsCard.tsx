import Link from "next/link";
import { db } from "@/lib/db";
import { Card } from "@/components/admin/ui";
import { SubmitButton } from "@/components/admin/client";
import { reissueMissingDocuments } from "@/app/actions/admin/taxDocuments";

const KIND: Record<string, string> = { SALES_INVOICE: "Invoice", CREDIT_NOTE: "Credit note", COMMISSION_INVOICE: "Commission invoice", COMMISSION_CREDIT: "Commission credit" };
const f = (fils: number) => (fils / 100).toLocaleString("en-AE", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/** Admin order page: tax documents issued for the order, plus "Issue missing documents". */
export async function TaxDocumentsCard({ orderId, number, paid }: { orderId: string; number: string; paid: boolean }) {
  const docs = await db.taxDocument.findMany({ where: { orderId }, orderBy: [{ issuedAt: "asc" }, { number: "asc" }] });
  return (
    <div id="documents">
      <Card
        title="Invoices & credit notes"
        actions={paid ? <form action={reissueMissingDocuments}><input type="hidden" name="number" value={number} /><SubmitButton className="btn-a text-xs" pendingText="Issuing…">Issue missing</SubmitButton></form> : null}
      >
        {docs.length === 0 ? (
          <p className="text-sm text-slate-500">{paid ? "No documents yet. Use \"Issue missing\" to create them." : "Invoices are issued when the order is paid."}</p>
        ) : (
          <ul className="divide-y divide-slate-100 text-sm">
            {docs.map((d) => {
              const sup = (() => { try { return JSON.parse(d.supplier).name as string; } catch { return ""; } })();
              return (
                <li key={d.id} className="flex items-center justify-between gap-3 py-2">
                  <div>
                    <Link href={`/documents/${d.id}`} target="_blank" className="font-medium text-slate-900 hover:underline">{d.number}</Link>
                    <span className="ms-2 text-xs text-slate-500">{KIND[d.kind] ?? d.kind}{!d.isTaxInvoice ? " (not a tax invoice)" : ""} · {d.supplierType === "SELLER" ? `Seller: ${sup}` : sup}</span>
                  </div>
                  <span className={`tabular-nums ${d.total < 0 ? "text-red-600" : ""}`}>AED {f(d.total)}</span>
                </li>
              );
            })}
          </ul>
        )}
      </Card>
    </div>
  );
}
