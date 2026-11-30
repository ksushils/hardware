import Link from "next/link";
import { db } from "@/lib/db";
import { requireSeller } from "@/lib/sellerAuth";
import { PageHeader, Card, Pagination, EmptyState, th, td } from "@/components/admin/ui";
import { money } from "@/components/ledger/bits";
import { parseParty } from "@/lib/taxDocuments";

export const metadata = { title: "Invoices" };
const PAGE = 50;
const LABEL: Record<string, string> = { SALES_INVOICE: "Sales invoice (to customer)", CREDIT_NOTE: "Credit note (to customer)", COMMISSION_INVOICE: "Commission invoice (to you)", COMMISSION_CREDIT: "Commission credit (to you)" };

export default async function SellerInvoices({ searchParams }: { searchParams: Promise<{ tab?: string; page?: string }> }) {
  const { seller } = await requireSeller();
  const sp = await searchParams;
  const tab = sp.tab === "commission" ? "commission" : "sales";
  const page = Math.max(1, Number(sp.page) || 1);
  // supplierId = this seller: their sales invoices/credit notes (issued on their behalf) and commission documents addressed to them
  const where = { supplierId: seller.id, kind: { in: tab === "sales" ? ["SALES_INVOICE", "CREDIT_NOTE"] : ["COMMISSION_INVOICE", "COMMISSION_CREDIT"] } };
  const [rows, total] = await Promise.all([
    db.taxDocument.findMany({ where, orderBy: [{ issuedAt: "desc" }, { number: "desc" }], skip: (page - 1) * PAGE, take: PAGE }),
    db.taxDocument.count({ where }),
  ]);
  const tabLink = (t: string, l: string) => <Link href={`/seller/invoices?tab=${t}`} className={`rounded-lg px-3 py-1.5 text-sm font-medium ${tab === t ? "bg-slate-900 text-white" : "bg-white text-slate-700 ring-1 ring-slate-200"}`}>{l}</Link>;
  return (
    <>
      <PageHeader
        title="Invoices"
        subtitle="Invoices the marketplace issues to your customers on your behalf (with your name and TRN), and our commission invoices to you. Keep them for at least 5 years."
        actions={<Link href={`/seller/invoices/export?tab=${tab}`} className="btn-a">Export CSV</Link>}
      />
      {!seller.vatRegistered && <p className="mb-4 rounded-lg border border-slate-200 bg-slate-50 px-4 py-2.5 text-sm text-slate-600">You&apos;re not registered for VAT, so your invoices are issued without VAT. If you register, add your TRN in <Link href="/seller/settings" className="underline">Shop settings</Link>.</p>}
      <div className="mb-3 flex gap-2">{tabLink("sales", "Sales invoices")}{tabLink("commission", "Commission")}</div>
      <Card pad={false}>
        {rows.length === 0 ? <EmptyState title="No documents yet" description={tab === "sales" ? "An invoice is issued for each paid order that includes your items." : "Commission is invoiced for delivered orders."} /> : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-slate-50"><tr><th className={th}>Number</th><th className={th}>Type</th><th className={th}>Issued</th><th className={th}>{tab === "sales" ? "Customer" : "From"}</th><th className={`${th} text-end`}>VAT</th><th className={`${th} text-end`}>Total</th></tr></thead>
              <tbody className="divide-y">
                {rows.map((d) => (
                  <tr key={d.id}>
                    <td className={`${td} font-medium`}><Link href={`/documents/${d.id}`} target="_blank" className="text-violet-700 underline">{d.number}</Link></td>
                    <td className={td}>{LABEL[d.kind]}{d.zeroRated && <span className="ms-1 text-xs text-sky-700">(zero-rated)</span>}</td>
                    <td className={`${td} text-slate-600`}>{d.issuedAt.toLocaleDateString("en-AE", { timeZone: "Asia/Dubai" })}</td>
                    <td className={td}>{tab === "sales" ? parseParty(d.recipient).name : parseParty(d.supplier).name}</td>
                    <td className={`${td} text-end tabular-nums`}>{money(d.vat)}</td>
                    <td className={`${td} text-end tabular-nums`}>{money(d.total)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <Pagination page={page} pageSize={PAGE} total={total} makeHref={(p) => `/seller/invoices?tab=${tab}&page=${p}`} />
      </Card>
    </>
  );
}
