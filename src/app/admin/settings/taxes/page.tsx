import Link from "next/link";
import { requirePermission } from "@/lib/auth";
import { getSettings } from "@/lib/settings";
import { Card, Field, PageHeader } from "@/components/admin/ui";
import FormShell from "@/components/admin/store/FormShell";
import { saveTaxes } from "@/app/actions/admin/settings";

export const metadata = { title: "Taxes" };

export default async function TaxSettings() {
  await requirePermission("settings");
  const s = await getSettings();
  return (
    <div>
      <PageHeader title="Taxes & duties" back="/admin/settings" />
      {s.tax.model === "DISCLOSED_AGENT" && !s.trn && (
        <div className="mb-4 rounded-lg border border-red-300 bg-red-50 px-4 py-3 text-sm text-red-800">
          <b>No store TRN.</b> The disclosed-agent model needs the platform&apos;s TRN on commission invoices and on the invoices it issues for its own sales. Add it in <Link href="/admin/settings/general" className="underline">General settings</Link>.
        </div>
      )}
      <FormShell action={saveTaxes}>
        <Card title="United Arab Emirates">
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="VAT rate (%)" help="UAE standard rate is 5%"><input name="rate" type="number" step="0.01" min={0} max={50} defaultValue={s.tax.rate} className="in-a" /></Field>
            <Field label="Tax label on invoices"><input name="label" defaultValue={s.tax.label} className="in-a" /></Field>
          </div>
          <label className="mt-4 flex items-center gap-2 text-sm text-slate-600"><input type="checkbox" checked disabled /> All prices include tax (required for UAE consumer pricing)</label>
          <p className="mt-3 text-xs text-slate-500">Your TRN is set in <a href="/admin/settings/general" className="underline">General settings</a>{s.trn ? ` (currently ${s.trn})` : ""} and printed on every tax invoice.</p>
        </Card>

        <Card title="Marketplace VAT model" className="mt-4">
          <div className="space-y-3 text-sm">
            <label className="flex gap-3 rounded-lg border border-slate-200 p-3">
              <input type="radio" name="model" value="DISCLOSED_AGENT" defaultChecked={s.tax.model === "DISCLOSED_AGENT"} className="mt-1" />
              <span><b>Disclosed agent</b> (recommended for most marketplaces)<br />
                <span className="text-slate-600">Each seller is the supplier of what they sell. The platform issues a separate invoice per seller, on the seller&apos;s behalf, with the seller&apos;s name and TRN (no VAT if the seller isn&apos;t registered). The platform charges VAT only on its own sales and on its commission to sellers.</span></span>
            </label>
            <label className="flex gap-3 rounded-lg border border-slate-200 p-3">
              <input type="radio" name="model" value="PRINCIPAL" defaultChecked={s.tax.model === "PRINCIPAL"} className="mt-1" />
              <span><b>Principal</b><br />
                <span className="text-slate-600">The platform is treated as buying from sellers and reselling: one invoice per order with the platform&apos;s TRN and VAT on every line.</span></span>
            </label>
            <p className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-800">
              Which model applies depends on your contracts with sellers and how the marketplace operates (FTA guide VATGEC1 on agents). Confirm with your tax adviser before choosing, and don&apos;t switch models mid-period — documents already issued are never changed.
            </p>
          </div>
        </Card>

        <Card title="Document numbering & commission invoices" className="mt-4">
          <div className="grid gap-4 sm:grid-cols-3">
            <Field label="Invoice prefix" help={`e.g. ${s.tax.invoicePrefix}-000123`}><input name="invoicePrefix" defaultValue={s.tax.invoicePrefix} maxLength={10} className="in-a" /></Field>
            <Field label="Credit note prefix"><input name="creditNotePrefix" defaultValue={s.tax.creditNotePrefix} maxLength={10} className="in-a" /></Field>
            <Field label="Commission invoice prefix" help="Commission credit notes use PREFIX-CN"><input name="commissionPrefix" defaultValue={s.tax.commissionPrefix} maxLength={10} className="in-a" /></Field>
          </div>
          <p className="mt-2 text-xs text-slate-500">Numbers are sequential with no gaps. Seller invoices use the seller&apos;s own series (SHOPCODE-INV-000001).</p>
          <Field label="Commission invoicing" className="mt-4">
            <select name="commissionInvoicing" defaultValue={s.tax.commissionInvoicing} className="in-a">
              <option value="MONTHLY">Monthly — one invoice per seller for last month&apos;s delivered orders (cron on the 1st)</option>
              <option value="PER_ORDER">Per order — when each seller order is delivered</option>
            </select>
          </Field>
        </Card>
      </FormShell>
    </div>
  );
}
