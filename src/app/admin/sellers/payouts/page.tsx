import Link from "next/link";
import { db } from "@/lib/db";
import { requirePermission } from "@/lib/auth";
import { Card, PageHeader, StatusBadge, Tabs, th, td } from "@/components/admin/ui";
import { SubmitButton } from "@/components/admin/client";
import Flash from "@/components/marketplace/Flash";
import { sellerBalance } from "@/lib/marketplace";
import { payoutFullBalance, processPayout } from "@/app/actions/admin/sellers";
import { createBatchAction } from "@/app/actions/admin/payouts";
import { nextPayoutDate, payoutCandidates } from "@/lib/payouts";
import { getSettings } from "@/lib/settings";

export const metadata = { title: "Seller payouts" };

export default async function PayoutsPage({ searchParams }: { searchParams: Promise<{ status?: string; msg?: string; error?: string }> }) {
  await requirePermission("sellers");
  const sp = await searchParams;
  const status = sp.status ?? "OPEN";
  const where = status === "OPEN" ? { status: { in: ["REQUESTED", "APPROVED"] } } : status === "ALL" ? {} : { status };
  const [payouts, sellers] = await Promise.all([
    db.payout.findMany({ where, include: { seller: true, batch: { select: { id: true, number: true } } }, orderBy: { requestedAt: "desc" }, take: 200 }),
    db.seller.findMany({ where: { status: { in: ["APPROVED", "SUSPENDED"] } }, orderBy: { shopName: "asc" } }),
  ]);
  const [batches, candidates, settings] = await Promise.all([db.payoutBatch.findMany({ orderBy: { createdAt: "desc" }, take: 12 }), payoutCandidates(), getSettings()]);
  const ready = candidates.filter((c) => c.e.eligible);
  const next = nextPayoutDate(new Date(), settings.payouts);
  const balances = await Promise.all(sellers.map(async (s) => {
    const [b, agg] = await Promise.all([sellerBalance(s.id), db.sellerOrder.aggregate({ where: { sellerId: s.id, status: { not: "CANCELLED" } }, _sum: { subtotal: true, commissionTotal: true, sellerEarning: true } })]);
    const paid = await db.payout.aggregate({ where: { sellerId: s.id, status: "PAID" }, _sum: { amount: true } });
    return { s, b, total: agg._sum.subtotal ?? 0, admin: agg._sum.commissionTotal ?? 0, sellerShare: agg._sum.sellerEarning ?? 0, paid: paid._sum.amount ?? 0 };
  }));
  return (
    <>
      <PageHeader back="/admin/sellers" title="Seller payouts" subtitle="Earnings become available after delivery plus the hold period. Transfer by bank, then mark the payout as paid with the reference." />
      <Flash msg={sp.msg} error={sp.error} />
      <div className="mb-5 grid gap-5 lg:grid-cols-2">
        <Card title="Next payout run">
          <p className="mb-3 text-sm text-slate-600">
            {settings.payouts.schedule === "MANUAL" ? "Payouts are manual." : `Schedule: ${settings.payouts.schedule.toLowerCase()}, next ${next?.toLocaleDateString("en-AE", { timeZone: "Asia/Dubai", weekday: "short", day: "numeric", month: "short" }) ?? "—"}.`}{" "}
            {ready.length} seller(s) ready · AED {ready.reduce((a, c) => a + c.e.amount, 0).toLocaleString()} new{ready.some((c) => c.openIds.length) ? " + open requests" : ""}. <Link href="/admin/settings/payouts" className="underline">Settings</Link>
          </p>
          <div className="max-h-64 overflow-y-auto">
            <table className="w-full text-sm">
              <tbody className="divide-y divide-slate-100">
                {candidates.map((c) => (
                  <tr key={c.sellerId} className="align-top">
                    <td className="py-1.5 pe-2"><Link href={`/admin/sellers/${c.sellerId}`} className="hover:underline">{c.shopName}</Link></td>
                    <td className="py-1.5 pe-2 whitespace-nowrap">{c.e.eligible ? <span className="font-semibold">AED {c.e.amount.toLocaleString()}{c.openIds.length ? ` + ${c.openIds.length} request(s)` : ""}</span> : <span className="text-slate-400">—</span>}{c.e.reserve > 0 && <p className="text-xs text-slate-500">reserve AED {c.e.reserve}</p>}</td>
                    <td className="py-1.5 text-xs">{c.e.eligible ? <span className="text-emerald-700">Ready</span> : <span className="text-amber-700">{c.e.reasons.join(" · ")}</span>}</td>
                  </tr>
                ))}
                {!candidates.length && <tr><td className="py-3 text-slate-500">No seller balances yet.</td></tr>}
              </tbody>
            </table>
          </div>
          <form action={createBatchAction} className="mt-3"><SubmitButton className="btn-a-primary" >Create payout batch now</SubmitButton></form>
        </Card>
        <Card title="Payout batches" pad={false}>
          <table className="w-full text-sm">
            <thead className="border-b bg-slate-50"><tr><th className={th}>Batch</th><th className={th}>Created</th><th className={th}>Payouts</th><th className={th}>Total</th><th className={th}>Status</th></tr></thead>
            <tbody className="divide-y divide-slate-100">
              {batches.map((b) => (
                <tr key={b.id}>
                  <td className={td}><Link href={`/admin/sellers/payouts/batches/${b.id}`} className="font-medium hover:underline">{b.number}</Link>{b.createdBy === "schedule" && <p className="text-xs text-slate-500">scheduled</p>}</td>
                  <td className={td}>{b.createdAt.toLocaleDateString("en-AE")}</td><td className={td}>{b.count}</td><td className={td}>AED {b.total.toLocaleString()}</td><td className={td}><StatusBadge status={b.status} /></td>
                </tr>
              ))}
              {!batches.length && <tr><td colSpan={5} className="p-6 text-center text-slate-500">No batches yet.</td></tr>}
            </tbody>
          </table>
        </Card>
      </div>
      <Card pad={false} className="mb-5">
        <Tabs current={status} tabs={[["OPEN", "Open requests"], ["PAID", "Paid"], ["REJECTED", "Rejected"], ["ALL", "All"]].map(([k, l]) => ({ key: k, label: l, href: `/admin/sellers/payouts?status=${k}` }))} />
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="border-b bg-slate-50"><tr><th className={th}>Requested</th><th className={th}>Seller</th><th className={th}>Amount</th><th className={th}>Bank</th><th className={th}>Status</th><th className={th}>Action</th></tr></thead>
            <tbody className="divide-y divide-slate-100">
              {payouts.map((p) => (
                <tr key={p.id} className="align-top">
                  <td className={td}>{p.requestedAt.toLocaleDateString("en-AE")}</td>
                  <td className={td}><Link href={`/admin/sellers/${p.sellerId}`} className="font-medium hover:underline">{p.seller.shopName}</Link></td>
                  <td className={`${td} font-semibold`}>AED {p.amount.toLocaleString()}</td>
                  <td className={td}><span className="text-xs">{p.seller.bankName} · {p.seller.accountName}<br /><span className="font-mono">{p.seller.iban ?? "No IBAN"}</span></span></td>
                  <td className={td}><StatusBadge status={p.status} />{p.batch && <p className="text-xs"><Link href={`/admin/sellers/payouts/batches/${p.batch.id}`} className="text-slate-500 underline">{p.batch.number}</Link></p>}{p.reference && <p className="text-xs text-slate-500">Ref {p.reference}</p>}{p.adminNote && <p className="text-xs text-slate-500">{p.adminNote}</p>}</td>
                  <td className={td}>
                    {["REQUESTED", "APPROVED"].includes(p.status) ? (
                      <div className="space-y-1.5">
                        {p.status === "REQUESTED" && <form action={processPayout}><input type="hidden" name="id" value={p.id} /><input type="hidden" name="action" value="approve" /><SubmitButton className="btn-a w-full">Approve</SubmitButton></form>}
                        <form action={processPayout} className="flex gap-1"><input type="hidden" name="id" value={p.id} /><input type="hidden" name="action" value="paid" /><input name="reference" placeholder="Transfer ref" className="in-a w-28 py-1" required /><SubmitButton className="btn-a-primary">Mark paid</SubmitButton></form>
                        <form action={processPayout} className="flex gap-1"><input type="hidden" name="id" value={p.id} /><input type="hidden" name="action" value="reject" /><input name="note" placeholder="Reason" className="in-a w-28 py-1" /><SubmitButton className="btn-a-danger">Reject</SubmitButton></form>
                      </div>
                    ) : "—"}
                  </td>
                </tr>
              ))}
              {!payouts.length && <tr><td colSpan={6} className="p-6 text-center text-slate-500">No payouts.</td></tr>}
            </tbody>
          </table>
        </div>
      </Card>
      <Card title="Seller income overview" pad={false}>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="border-b bg-slate-50"><tr><th className={th}>Seller</th><th className={th}>Total sales</th><th className={th}>Commission</th><th className={th}>Seller share</th><th className={th}>Paid out</th><th className={th}>Available</th><th className={th}>In hold</th><th className={th} /></tr></thead>
            <tbody className="divide-y divide-slate-100">
              {balances.map(({ s, b, total, admin, sellerShare, paid }) => (
                <tr key={s.id}>
                  <td className={td}><Link href={`/admin/sellers/${s.id}`} className="font-medium hover:underline">{s.shopName}</Link></td>
                  <td className={td}>AED {total.toLocaleString()}</td><td className={td}>AED {admin.toLocaleString()}</td><td className={td}>AED {sellerShare.toLocaleString()}</td>
                  <td className={td}>AED {paid.toLocaleString()}</td><td className={`${td} font-semibold`}>AED {b.available.toLocaleString()}{s.payoutHold && <p className="text-xs font-normal text-red-600">On hold</p>}{s.pendingBankAt && <p className="text-xs font-normal text-amber-700">Bank change pending</p>}</td><td className={td}>AED {b.pending.toLocaleString()}</td>
                  <td className={td}>{b.available > 0 && <form action={payoutFullBalance}><input type="hidden" name="sellerId" value={s.id} /><SubmitButton className="btn-a">Pay out balance</SubmitButton></form>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
    </>
  );
}
