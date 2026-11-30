import Link from "next/link";
import { requirePermission } from "@/lib/auth";
import { getSettings } from "@/lib/settings";
import { nextPayoutDate } from "@/lib/payouts";
import { allPayoutProviders } from "@/lib/payoutProviders";
import { Card, Field, PageHeader } from "@/components/admin/ui";
import FormShell from "@/components/admin/store/FormShell";
import { Grid, Toggle } from "@/components/admin/store/inputs";
import { savePayoutSettings } from "@/app/actions/admin/payouts";

export const metadata = { title: "Payouts & seller compliance" };
const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

export default async function PayoutSettings() {
  await requirePermission("settings");
  const s = await getSettings();
  const p = s.payouts, m = s.marketplace;
  const next = nextPayoutDate(new Date(), p);
  return (
    <div>
      <PageHeader title="Payouts & seller compliance" back="/admin/settings" subtitle="How and when sellers get paid" />
      <FormShell action={savePayoutSettings}>
        <Card title="Payout schedule">
          <p className="mb-3 text-sm text-slate-600">On each payout day the daily job (<code>/api/cron/sellers</code>) drafts a batch of every seller with a payable balance. Staff approve it, export the bank file and mark it paid in <Link href="/admin/sellers/payouts" className="underline">Seller payouts</Link>. Earnings become payable {m.holdDays} days after delivery (set in <Link href="/admin/sellers/commission" className="underline">commission settings</Link>); minimum payout AED {m.minPayout}.</p>
          <Grid>
            <Field label="Schedule">
              <select name="schedule" defaultValue={p.schedule} className="in-a">
                <option value="WEEKLY">Weekly</option><option value="BIWEEKLY">Every two weeks</option><option value="MONTHLY">Monthly</option><option value="MANUAL">Manual only</option>
              </select>
            </Field>
            <Field label="Payout weekday (weekly / every two weeks)"><select name="weekday" defaultValue={p.weekday} className="in-a">{DAYS.map((d, i) => <option key={d} value={i}>{d}</option>)}</select></Field>
            <Field label="Day of month (monthly; 29–31 use the last day in short months)"><input name="monthDay" type="number" min={1} max={31} defaultValue={p.monthDay} className="in-a" /></Field>
            <Field label="Default reserve (% of payable balance kept back)"><input name="reservePercent" type="number" step="0.5" min={0} max={100} defaultValue={p.reservePercent} className="in-a" /></Field>
          </Grid>
          <Toggle name="autoCreateBatch" label="Draft the batch automatically on payout days" help="Batches are never paid automatically — staff always approve them." defaultChecked={p.autoCreateBatch} />
          <p className="mt-2 text-xs text-slate-500">Next payout day: {next ? next.toLocaleDateString("en-AE", { timeZone: "Asia/Dubai", weekday: "long", day: "numeric", month: "long" }) : "manual"}.</p>
        </Card>
        <Card title="Payout method">
          <Field label="Provider">
            <select name="provider" defaultValue={p.provider} className="in-a">
              {allPayoutProviders().map((x) => <option key={x.id} value={x.id} disabled={x.id !== "MANUAL_BANK_TRANSFER"}>{x.label}</option>)}
            </select>
          </Field>
          <p className="mt-2 text-xs text-slate-500">Split payments through Stripe Connect or Tap will plug into the same batches, holds and ledger once a provider is chosen.</p>
        </Card>
        <Card title="Bank-detail changes">
          <Field label="Cooldown after a seller changes their IBAN (hours)"><input name="bankChangeCooldownHours" type="number" min={0} max={720} defaultValue={p.bankChangeCooldownHours} className="in-a" /></Field>
          <p className="mt-2 text-xs text-slate-500">A new IBAN must be confirmed from the seller&apos;s email and approved by staff after the cooldown. Payouts pause meanwhile. This stops a stolen seller login from redirecting money.</p>
        </Card>
        <Card title="Trade licences (KYC)">
          <Grid>
            <Field label="Remind sellers this many days before expiry"><input name="licenceReminderDays" type="number" min={1} max={180} defaultValue={m.licenceReminderDays} className="in-a" /></Field>
          </Grid>
          <Toggle name="suspendOnLicenceExpiry" label="Pause a seller's shop automatically when the licence expires" help="Their products can't be bought until you reactivate them. Earned balances are not affected." defaultChecked={m.suspendOnLicenceExpiry} />
        </Card>
      </FormShell>
    </div>
  );
}
