import { notFound } from "next/navigation";
import { loadDocumentFor } from "@/lib/docAccess";
import { docTitle, parseLines, parseParty, type Party } from "@/lib/taxDocuments";
import { getSettings } from "@/lib/settings";
import { db } from "@/lib/db";
import { PrintButton } from "@/components/admin/client";

export const dynamic = "force-dynamic";
export const metadata = { title: "Tax document", robots: { index: false, follow: false } };

const f = (fils: number) => (fils / 100).toLocaleString("en-AE", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const d8 = (d: Date) => d.toLocaleDateString("en-AE", { dateStyle: "long", timeZone: "Asia/Dubai" });

function PartyBlock({ label, ar, p }: { label: string; ar: string; p: Party }) {
  return (
    <div>
      <p className="text-xs font-semibold uppercase text-slate-500">{label} <span dir="rtl" className="normal-case">· {ar}</span></p>
      <p className="font-semibold">{p.name}{p.tradingName && p.tradingName !== p.name ? <span className="font-normal text-slate-600"> ({p.tradingName})</span> : null}</p>
      {p.address && <p className="text-slate-600">{p.address}{p.emirate ? `, ${p.emirate}` : ""}</p>}
      {!p.address && p.emirate && <p className="text-slate-600">{p.emirate}</p>}
      <p className="text-slate-600">United Arab Emirates{p.resident === false ? " (non-resident)" : ""}</p>
      {(p.email || p.phone) && <p className="text-slate-600">{[p.email, p.phone].filter(Boolean).join(" · ")}</p>}
      {p.trn ? <p className="mt-1 font-semibold">TRN <span dir="rtl">(الرقم الضريبي)</span>: {p.trn}</p> : p.vatRegistered === false ? <p className="mt-1 text-xs text-slate-500">Not registered for VAT · غير مسجل لضريبة القيمة المضافة</p> : null}
    </div>
  );
}

export default async function DocumentPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ k?: string }> }) {
  const [{ id }, { k }] = await Promise.all([params, searchParams]);
  const found = await loadDocumentFor(id, k);
  if (!found) notFound();
  const { doc, orderNumber } = found;
  const s = await getSettings();
  const supplier = parseParty(doc.supplier), recipient = parseParty(doc.recipient), lines = parseLines(doc.lines);
  const [en, ar] = docTitle(doc);
  const original = doc.originalId ? await db.taxDocument.findUnique({ where: { id: doc.originalId }, select: { number: true, issuedAt: true } }) : null;
  const isCredit = doc.kind === "CREDIT_NOTE" || doc.kind === "COMMISSION_CREDIT";
  const rate = lines.find((l) => l.vatRate)?.vatRate ?? 0;

  return (
    <div className="min-h-screen bg-slate-100 py-8 print:bg-white print:py-0">
      <div className="mx-auto max-w-3xl px-4 print:px-0">
        <div className="mb-4 flex justify-end gap-2 print:hidden"><PrintButton /></div>
        <div className="rounded-xl border border-slate-200 bg-white p-8 text-sm text-slate-900 print:border-0 print:p-0">
          <div className="flex flex-wrap justify-between gap-6">
            <PartyBlock label="Supplier" ar="المورد" p={supplier} />
            <div className="text-end">
              <p className="text-xl font-bold uppercase">{en}</p>
              <p dir="rtl" className="text-lg font-bold">{ar}</p>
              <p className="mt-2">No. · الرقم: <b>{doc.number}</b></p>
              <p>Date · التاريخ: {d8(doc.issuedAt)}</p>
              {orderNumber && <p>Order · الطلب: {orderNumber}</p>}
              {doc.periodStart && doc.periodEnd && <p>Period · الفترة: {d8(doc.periodStart)} – {d8(new Date(doc.periodEnd.getTime() - 1))}</p>}
              {original && <p className="font-semibold">Credits invoice · بخصوص الفاتورة: {original.number} ({d8(original.issuedAt)})</p>}
            </div>
          </div>

          <div className="mt-6 rounded-lg bg-slate-50 p-4"><PartyBlock label={doc.kind.startsWith("COMMISSION") ? "Bill to (seller)" : "Customer"} ar={doc.kind.startsWith("COMMISSION") ? "إلى (البائع)" : "العميل"} p={recipient} /></div>

          {doc.issuedBy && (
            <p className="mt-4 rounded-lg border border-slate-200 p-3 text-xs text-slate-600">
              Issued by {doc.issuedBy}{s.trn ? ` (TRN ${s.trn})` : ""} as disclosed agent, on behalf of the supplier named above.
              <span dir="rtl" className="block">صادرة من {doc.issuedBy} بصفته وكيلاً معلناً نيابةً عن المورد المذكور أعلاه.</span>
            </p>
          )}

          <table className="mt-6 w-full">
            <thead>
              <tr className="border-b-2 border-slate-900 text-xs uppercase text-slate-600">
                <th className="py-2 text-start">Description · الوصف</th><th className="text-end">Qty</th><th className="text-end">Unit excl. VAT</th><th className="text-end">Net · الصافي</th><th className="text-end">VAT · الضريبة</th><th className="text-end">Total · الإجمالي</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {lines.map((l, i) => (
                <tr key={i}>
                  <td className="py-2">{l.description}{l.sku && <span className="block text-xs text-slate-400">SKU {l.sku}</span>}{l.vatRate ? <span className="block text-xs text-slate-400">VAT {l.vatRate}%</span> : null}</td>
                  <td className="text-end">{l.qty}</td>
                  <td className="text-end">{f(Math.round(l.net / (l.qty || 1)))}</td>
                  <td className="text-end">{f(l.net)}</td>
                  <td className="text-end">{f(l.vat)}</td>
                  <td className="text-end">{f(l.gross)}</td>
                </tr>
              ))}
            </tbody>
          </table>

          <div className="ms-auto mt-4 w-full max-w-xs space-y-1">
            <div className="flex justify-between"><span>Total excl. VAT · المجموع بدون الضريبة</span><span>{doc.currency} {f(doc.net)}</span></div>
            <div className="flex justify-between"><span>VAT{rate ? ` ${rate}%` : ""} · ضريبة القيمة المضافة</span><span>{doc.currency} {f(doc.vat)}</span></div>
            <div className="flex justify-between border-t-2 border-slate-900 pt-1 text-base font-bold"><span>{isCredit ? "Total credited · إجمالي الإشعار" : "Total · الإجمالي"}</span><span>{doc.currency} {f(doc.total)}</span></div>
          </div>

          <div className="mt-8 space-y-1 text-xs text-slate-500">
            {doc.zeroRated && <p>Zero-rated: services supplied to a non-resident recipient. · خاضع لنسبة الصفر: خدمات مقدمة إلى غير مقيم.</p>}
            {!doc.isTaxInvoice && !isCredit && <p>This is not a tax invoice: the supplier is not registered for VAT. · هذه ليست فاتورة ضريبية: المورد غير مسجل لضريبة القيمة المضافة.</p>}
            {doc.kind === "SALES_INVOICE" && doc.vatModel === "DISCLOSED_AGENT" && doc.supplierType === "PLATFORM" && <p>Items sold by marketplace sellers are invoiced separately by each seller.</p>}
            <p>Amounts in {doc.currency}. Prices include VAT where charged.</p>
          </div>
        </div>
      </div>
    </div>
  );
}
