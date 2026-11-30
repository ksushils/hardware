import Link from "next/link";
import { db } from "@/lib/db";
import { requireSeller } from "@/lib/sellerAuth";
import { getSettings } from "@/lib/settings";
import { sellerPayoutStatus } from "@/lib/payouts";
import { Card, PageHeader, Stat, StatusBadge, th, td } from "@/components/admin/ui";
import PayoutForm from "@/components/marketplace/PayoutForm";

export const metadata = { title: "Payouts" };

export default async function SellerPayouts() {
  const { seller } = await requireSeller();
  const [st, payouts, s] = await Promise.all([sellerPayoutStatus(seller.id), db.payout.findMany({ where: { sellerId: seller.id }, orderBy: { requestedAt: "desc" } }), getSettings()]);
  const blocked = seller.payoutHold || !!seller.pendingBankAt || !seller.iban;
  const withdrawable = blocked ? 0 : st.withdrawable;
  const nextLabel = st.nextPayout ? st.nextPayout.toLocaleDateString("en-AE", { timeZone: "Asia/Dubai", weekday: "long", day: "numeric", month: "long" }) : null;
  return (
    <>
      <PageHeader title="Payouts" />
      {seller.payoutHold && <p className="mb-4 rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-800"><b>Payouts are on hold.</b> {seller.payoutHoldReason} Contact us if you have questions.</p>}
      {seller.pendingBankAt && <p className="mb-4 rounded-xl border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">A change to your bank account is being confirmed. Payouts resume once it&apos;s approved. <Link href="/seller/settings" className="underline">Details</Link></p>}
      {st.negative > 0 && <p className="mb-4 rounded-xl border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">Your balance is <b>−AED {st.negative}</b> (refunds or adjustments were larger than available earnings). It is recovered automatically from your next earnings.</p>}
      <div className="mb-5 grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat label="Available to withdraw" value={`AED ${withdrawable.toLocaleString()}`} />
        <Stat label="In hold period" value={`AED ${Math.max(0, st.pending).toLocaleString()}`} sub={`Released ${s.marketplace.holdDays} days after delivery`} />
        <Stat label="Reserved" value={`AED ${st.reserve.toLocaleString()}`} sub={st.reserve > 0 ? "Kept back as a rolling reserve" : "No reserve"} />
        <Stat label="Requested, not paid" value={`AED ${st.money.openPayouts.toLocaleString()}`} />
      </div>
      <Card title="Withdraw" className="mb-5">
        <p className="mb-3 text-sm text-slate-600">
          {nextLabel ? <>Automatic payouts run <b>{s.payouts.schedule === "MONTHLY" ? "monthly" : s.payouts.schedule === "BIWEEKLY" ? "every two weeks" : "weekly"}</b> — next on <b>{nextLabel}</b> for balances of AED {s.marketplace.minPayout} or more. You can also request one now.</> : <>Request a payout of AED {s.marketplace.minPayout} or more.</>}
        </p>
        {seller.iban ? <p className="mb-3 text-sm text-slate-600">Paid by bank transfer to {seller.bankName} · <span className="font-mono">{seller.iban}</span>{!seller.bankVerifiedAt && <span className="ms-1 text-amber-700">(being verified by our team)</span>}</p> : <p className="mb-3 text-sm text-amber-700">Add your IBAN in <Link href="/seller/settings" className="underline">Shop settings</Link> to withdraw.</p>}
        <PayoutForm available={withdrawable} min={s.marketplace.minPayout} />
      </Card>
      <Card title="History" pad={false}>
        <table className="w-full text-sm">
          <thead className="border-b bg-slate-50"><tr><th className={th}>Requested</th><th className={th}>Amount</th><th className={th}>Status</th><th className={th}>Reference</th><th className={th}>Paid</th></tr></thead>
          <tbody className="divide-y divide-slate-100">
            {payouts.map((p) => <tr key={p.id}><td className={td}>{p.requestedAt.toLocaleDateString("en-AE")}</td><td className={td}>AED {p.amount}</td><td className={td}><StatusBadge status={p.status} />{p.adminNote && !p.adminNote.startsWith("Created by payout batch") && <p className="text-xs text-slate-500">{p.adminNote}</p>}{p.adminNote?.startsWith("Created by payout batch") && <p className="text-xs text-slate-500">Scheduled payout</p>}</td><td className={td}>{p.reference ?? "—"}</td><td className={td}>{p.paidAt?.toLocaleDateString("en-AE") ?? "—"}</td></tr>)}
            {!payouts.length && <tr><td colSpan={5} className="p-6 text-center text-slate-500">No payouts yet.</td></tr>}
          </tbody>
        </table>
      </Card>
    </>
  );
}
