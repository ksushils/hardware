import Link from "next/link";
import { db } from "@/lib/db";
import { PageHeader, Card, Pagination, EmptyState, Field, th, td } from "@/components/admin/ui";
import { SubmitButton } from "@/components/admin/client";
import { Flash, money } from "@/components/ledger/bits";
import { documentWhere, type DocFilters } from "@/lib/taxReports";
import { parseParty } from "@/lib/taxDocuments";
import { EINVOICE_KINDS } from "@/lib/einvoice";
import { getSettings } from "@/lib/settings";
import { runCommissionInvoicing } from "@/app/actions/admin/taxDocuments";

export const metadata = { title: "Tax documents" };
const PAGE = 50;
const KINDS: [string, string][] = [["SALES_INVOICE", "Sales invoice"], ["CREDIT_NOTE", "Credit note"], ["COMMISSION_INVOICE", "Commission invoice"], ["COMMISSION_CREDIT", "Commission credit"]];
type SP = DocFilters & { page?: string; msg?: string; error?: string };

export default async function DocumentsPage({ searchParams }: { searchParams: Promise<SP> }) {
  const sp = await searchParams;
  const page = Math.max(1, Number(sp.page) || 1);
  const where = documentWhere(sp);
  const [rows, total, sellers, s] = await Promise.all([
    db.taxDocument.findMany({ where, orderBy: [{ issuedAt: "desc" }, { number: "desc" }], skip: (page - 1) * PAGE, take: PAGE }),
    db.taxDocument.count({ where }),
    db.seller.findMany({ select: { id: true, shopName: true }, orderBy: { shopName: "asc" } }),
    getSettings(),
  ]);
  const filters = new URLSearchParams(Object.entries(sp).filter(([k, v]) => v && ["kind", "from", "to", "q", "seller", "einvoice"].includes(k)) as [string, string][]);
  const qs = (p: number) => { const u = new URLSearchParams(filters); u.set("page", String(p)); return `/admin/finance/documents?${u}`; };
  const xmlQs = new URLSearchParams(filters); xmlQs.set("format", "xml");
  const orders = new Map((await db.order.findMany({ where: { id: { in: rows.map((r) => r.orderId).filter((x): x is string => !!x) } }, select: { id: true, number: true } })).map((o) => [o.id, o.number]));
  const lastMonth = (() => { const d = new Date(Date.now() + 4 * 3600_000); d.setUTCDate(1); d.setUTCMonth(d.getUTCMonth() - 1); return d.toISOString().slice(0, 7); })();

  return (
    <>
      <PageHeader
        title="Tax documents"
        subtitle={`${total} document${total === 1 ? "" : "s"} · invoices, credit notes and commission invoices are immutable once issued (keep for at least 5 years)`}
        actions={<>
          <Link href={`/admin/finance/documents/export?${filters}`} className="btn-a">Export CSV</Link>
          <Link href={`/admin/finance/documents/export?${xmlQs}`} className="btn-a" title="Commission documents in the filter, as PINT-AE-style XML">E-invoice XML (ZIP)</Link>
        </>}
      />
      <Flash msg={sp.msg} error={sp.error} />
      {s.tax.model === "DISCLOSED_AGENT" && !s.trn && (
        <div className="mb-4 rounded-lg border border-red-200 bg-red-50 px-4 py-2.5 text-sm text-red-700">The store has no TRN set (Settings → General). Platform and commission documents can&apos;t be valid tax invoices without it.</div>
      )}
      <Card className="mb-4">
        <form className="grid gap-2 md:grid-cols-7">
          <select name="kind" defaultValue={sp.kind ?? ""} className="in-a"><option value="">All kinds</option>{KINDS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
          <select name="seller" defaultValue={sp.seller ?? ""} className="in-a"><option value="">All suppliers / sellers</option>{sellers.map((x) => <option key={x.id} value={x.id}>{x.shopName}</option>)}</select>
          <select name="einvoice" defaultValue={sp.einvoice ?? ""} className="in-a"><option value="">Any e-invoice status</option><option value="NOT_SENT">Not sent</option><option value="EXPORTED">Exported</option><option value="SENT">Sent</option></select>
          <input type="date" name="from" defaultValue={sp.from} className="in-a" aria-label="From" />
          <input type="date" name="to" defaultValue={sp.to} className="in-a" aria-label="To" />
          <input name="q" defaultValue={sp.q} placeholder="Number, name or TRN" className="in-a" />
          <button className="btn-a-primary">Filter</button>
        </form>
      </Card>
      <Card pad={false}>
        {rows.length === 0 ? <EmptyState title="No documents match" description="Documents are issued automatically when orders are paid, refunded, and when commission is invoiced." /> : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-slate-50"><tr><th className={th}>Number</th><th className={th}>Kind</th><th className={th}>Issued</th><th className={th}>Supplier → recipient</th><th className={th}>Order</th><th className={`${th} text-end`}>VAT</th><th className={`${th} text-end`}>Total</th><th className={th} /></tr></thead>
              <tbody className="divide-y">
                {rows.map((d) => (
                  <tr key={d.id}>
                    <td className={`${td} font-medium`}><Link href={`/documents/${d.id}`} target="_blank" className="hover:underline">{d.number}</Link></td>
                    <td className={td}>{KINDS.find(([k]) => k === d.kind)?.[1] ?? d.kind}{!d.isTaxInvoice && <span className="ms-1 text-xs text-amber-700">(not tax inv.)</span>}{d.zeroRated && <span className="ms-1 text-xs text-sky-700">0%</span>}</td>
                    <td className={`${td} text-slate-600`}>{d.issuedAt.toLocaleDateString("en-AE", { timeZone: "Asia/Dubai" })}</td>
                    <td className={td}>{parseParty(d.supplier).name} <span className="text-slate-400">→</span> {parseParty(d.recipient).name}</td>
                    <td className={td}>{d.orderId && orders.get(d.orderId) ? <Link className="underline" href={`/admin/orders/${orders.get(d.orderId)}`}>{orders.get(d.orderId)}</Link> : "–"}</td>
                    <td className={`${td} text-end tabular-nums`}>{money(d.vat)}</td>
                    <td className={`${td} text-end tabular-nums`}>{money(d.total)}</td>
                    <td className={`${td} text-end`}>{EINVOICE_KINDS.includes(d.kind) && <a href={`/admin/finance/documents/${d.id}/xml`} className="text-xs underline">XML{d.einvoiceStatus !== "NOT_SENT" ? ` (${d.einvoiceStatus.toLowerCase()})` : ""}</a>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <Pagination page={page} pageSize={PAGE} total={total} makeHref={qs} />
      </Card>
      <Card title="Commission invoicing" className="mt-4">
        <p className="mb-3 text-sm text-slate-600">
          {s.tax.commissionInvoicing === "MONTHLY"
            ? "Commission invoices are issued monthly by the cron job (/api/cron/invoices on the 1st). Run a month manually here if the cron was down — it never issues duplicates."
            : "Commission is invoiced per order when a seller order is delivered. You can still run a month here to catch anything missed."}
        </p>
        <form action={runCommissionInvoicing} className="flex flex-wrap items-end gap-2">
          <Field label="Month"><input type="month" name="month" defaultValue={lastMonth} className="in-a" required /></Field>
          <SubmitButton className="btn-a" pendingText="Issuing…">Issue commission invoices</SubmitButton>
        </form>
      </Card>
    </>
  );
}
