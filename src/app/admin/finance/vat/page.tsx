import Link from "next/link";
import { PageHeader, Card, th, td } from "@/components/admin/ui";
import { money } from "@/components/ledger/bits";
import { vatReport } from "@/lib/taxReports";
import { getSettings } from "@/lib/settings";
import { vatPeriod } from "./period";

export const metadata = { title: "VAT report" };

function Row({ label, a, note, strong }: { label: string; a: { net: number; vat: number }; note?: string; strong?: boolean }) {
  return (
    <tr className={strong ? "bg-slate-50 font-semibold" : ""}>
      <td className={td}>{label}{note && <span className="block text-xs font-normal text-slate-500">{note}</span>}</td>
      <td className={`${td} text-end tabular-nums`}>{money(a.net)}</td>
      <td className={`${td} text-end tabular-nums`}>{money(a.vat)}</td>
    </tr>
  );
}

export default async function VatPage({ searchParams }: { searchParams: Promise<{ from?: string; to?: string }> }) {
  const p = vatPeriod(await searchParams);
  const [r, s] = await Promise.all([vatReport(p.start, p.end), getSettings()]);
  const qs = new URLSearchParams({ from: p.from, to: p.to });
  const head = <thead className="bg-slate-50"><tr><th className={th}>Line</th><th className={`${th} text-end`}>Net</th><th className={`${th} text-end`}>VAT</th></tr></thead>;
  return (
    <>
      <PageHeader
        title="VAT report"
        subtitle={`${p.from} to ${p.to} · built from ${r.docCount} issued document${r.docCount === 1 ? "" : "s"} · VAT model: ${s.tax.model === "DISCLOSED_AGENT" ? "disclosed agent" : "principal"}`}
        actions={<Link href={`/admin/finance/vat/export?${qs}`} className="btn-a">Export CSV</Link>}
      />
      <p className="mb-4 rounded-lg border border-amber-200 bg-amber-50 px-4 py-2.5 text-sm text-amber-800">
        This report supports your VAT return — it does not replace it. File the return (VAT201) on the FTA portal and have your tax adviser review it. Only documents issued in the period are counted.
      </p>
      <Card className="mb-4">
        <form className="flex flex-wrap items-end gap-2">
          <label className="text-sm">From <input type="date" name="from" defaultValue={p.from} className="in-a" /></label>
          <label className="text-sm">To <input type="date" name="to" defaultValue={p.to} className="in-a" /></label>
          <button className="btn-a-primary">Show</button>
        </form>
      </Card>
      <div className="grid gap-4 lg:grid-cols-2">
        <Card title="Standard-rated supplies by emirate (VAT201 box 1)" pad={false}>
          <table className="w-full text-sm">{head}<tbody className="divide-y">
            {r.emirates.length === 0 && <tr><td className={td} colSpan={3}>No standard-rated documents in this period.</td></tr>}
            {r.emirates.map(([e, a]) => <Row key={e} label={e} a={a} />)}
            <Row label="Total" a={r.standard} strong />
          </tbody></table>
          <p className="px-4 py-2 text-xs text-slate-500">Platform sales use the delivery emirate; resident commission uses the seller&apos;s emirate.</p>
        </Card>
        <Card title="What makes up the platform's output VAT" pad={false}>
          <table className="w-full text-sm">{head}<tbody className="divide-y">
            <Row label="Platform sales" note="Store-owned goods, Care+, delivery and COD fees" a={r.platformSales} />
            <Row label="Commission — resident sellers" note="5% standard-rated" a={r.commissionResident} />
            <Row label="Commission — non-resident sellers" note="Zero-rated (VAT201 box 4)" a={r.commissionZero} />
            <Row label="Credit-note adjustments" note="Already included in the lines above" a={r.credits} />
          </tbody></table>
        </Card>
        <Card title="For information: sales made as agent" pad={false}>
          <table className="w-full text-sm">{head}<tbody className="divide-y">
            <Row label="VAT-registered sellers" note="The seller accounts for this VAT on their own return" a={r.agentRegistered} />
            <Row label="Non-registered sellers" note="No VAT charged" a={r.agentUnregistered} />
          </tbody></table>
          <p className="px-4 py-2 text-xs text-slate-500">{r.agentCount} seller invoice(s) issued on sellers&apos; behalf. Under the disclosed-agent model these are not the platform&apos;s supplies.</p>
        </Card>
      </div>
    </>
  );
}
