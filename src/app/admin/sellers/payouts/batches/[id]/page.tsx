import Link from "next/link";
import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { requirePermission } from "@/lib/auth";
import { Card, PageHeader, StatusBadge, th, td } from "@/components/admin/ui";
import { ConfirmButton, SubmitButton } from "@/components/admin/client";
import Flash from "@/components/marketplace/Flash";
import { approveBatchAction, cancelBatchAction, markBatchPaidAction, removeFromBatchAction } from "@/app/actions/admin/payouts";

export const metadata = { title: "Payout batch" };

export default async function BatchPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ msg?: string; error?: string }> }) {
  await requirePermission("sellers");
  const { id } = await params;
  const sp = await searchParams;
  const b = await db.payoutBatch.findUnique({ where: { id }, include: { payouts: { include: { seller: true }, orderBy: { requestedAt: "asc" } } } });
  if (!b) notFound();
  const users = await db.user.findMany({ where: { id: { in: [b.createdBy, b.approvedBy].filter((x): x is string => !!x) } }, select: { id: true, name: true } });
  const who = (uid: string | null) => (uid === "schedule" ? "Schedule" : users.find((u) => u.id === uid)?.name ?? "—");
  const editable = ["DRAFT", "APPROVED"].includes(b.status);
  const ibanChanged = (p: (typeof b.payouts)[number]) => p.status !== "PAID" && !!p.ibanSnapshot && p.ibanSnapshot !== p.seller.iban;
  return (
    <>
      <PageHeader back="/admin/sellers/payouts" title={`Payout batch ${b.number}`} subtitle={`${b.count} payout(s) · AED ${b.total.toLocaleString()}`} />
      <Flash msg={sp.msg} error={sp.error} />
      <div className="mb-5 grid gap-5 lg:grid-cols-[1fr_320px]">
        <Card pad={false}>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="border-b bg-slate-50"><tr><th className={th}>Seller</th><th className={th}>Amount</th><th className={th}>Pay to</th><th className={th}>Status</th><th className={th} /></tr></thead>
              <tbody className="divide-y divide-slate-100">
                {b.payouts.map((p) => (
                  <tr key={p.id} className="align-top">
                    <td className={td}><Link href={`/admin/sellers/${p.sellerId}`} className="font-medium hover:underline">{p.seller.shopName}</Link><p className="text-xs text-slate-500">{p.adminNote?.startsWith("Created by payout batch") ? "Scheduled balance" : `Seller request ${p.requestedAt.toLocaleDateString("en-AE")}`}</p>
                      {p.seller.payoutHold && <p className="text-xs text-red-600">Seller now on hold</p>}{p.seller.pendingBankAt && <p className="text-xs text-amber-700">Bank change pending</p>}</td>
                    <td className={`${td} font-semibold`}>AED {p.amount.toLocaleString()}</td>
                    <td className={td}><span className="text-xs">{p.accountNameSnapshot ?? p.seller.accountName} · {p.bankNameSnapshot ?? p.seller.bankName}<br /><span className="font-mono">{p.ibanSnapshot ?? p.seller.iban}</span></span>{ibanChanged(p) && <p className="text-xs text-red-600">IBAN changed since drafting</p>}</td>
                    <td className={td}><StatusBadge status={p.status} />{p.reference && <p className="text-xs text-slate-500">Ref {p.reference}</p>}</td>
                    <td className={td}>{editable && p.status !== "PAID" && <form action={removeFromBatchAction}><input type="hidden" name="batchId" value={b.id} /><input type="hidden" name="payoutId" value={p.id} /><SubmitButton className="btn-a">Remove</SubmitButton></form>}</td>
                  </tr>
                ))}
                {!b.payouts.length && <tr><td colSpan={5} className="p-6 text-center text-slate-500">No payouts in this batch.</td></tr>}
              </tbody>
            </table>
          </div>
        </Card>
        <div className="space-y-5">
          <Card title="Status">
            <p className="mb-2"><StatusBadge status={b.status} /></p>
            <dl className="space-y-1 text-sm">
              <div className="flex justify-between"><dt className="text-slate-500">Created</dt><dd>{b.createdAt.toLocaleString("en-AE", { timeZone: "Asia/Dubai" })} · {who(b.createdBy)}</dd></div>
              {b.approvedAt && <div className="flex justify-between"><dt className="text-slate-500">Approved</dt><dd>{b.approvedAt.toLocaleString("en-AE", { timeZone: "Asia/Dubai" })} · {who(b.approvedBy)}</dd></div>}
              {b.exportedAt && <div className="flex justify-between"><dt className="text-slate-500">Bank file</dt><dd>{b.exportedAt.toLocaleString("en-AE", { timeZone: "Asia/Dubai" })}</dd></div>}
              {b.paidAt && <div className="flex justify-between"><dt className="text-slate-500">Paid</dt><dd>{b.paidAt.toLocaleString("en-AE", { timeZone: "Asia/Dubai" })}</dd></div>}
            </dl>
            {b.note && <p className="mt-2 text-xs text-slate-500">{b.note}</p>}
          </Card>
          {b.status === "DRAFT" && b.count > 0 && (
            <Card title="1. Approve">
              <p className="mb-3 text-xs text-slate-500">Approval re-checks every seller and drops anyone now on hold or with a bank change.</p>
              <form action={approveBatchAction}><input type="hidden" name="id" value={b.id} /><SubmitButton className="btn-a-primary w-full">Approve batch</SubmitButton></form>
            </Card>
          )}
          {["APPROVED", "EXPORTED"].includes(b.status) && (
            <>
              <Card title="2. Bank file">
                <p className="mb-3 text-xs text-slate-500">One transfer per seller. Upload it to your bank&apos;s bulk payments, or pay each line manually.</p>
                <div className="flex gap-2">
                  <a href={`/api/admin/payouts/${b.id}/export?format=csv`} className="btn-a flex-1">Download CSV</a>
                  <a href={`/api/admin/payouts/${b.id}/export?format=xlsx`} className="btn-a flex-1">Download Excel</a>
                </div>
              </Card>
              <Card title="3. Mark paid">
                <form action={markBatchPaidAction} className="space-y-2"><input type="hidden" name="id" value={b.id} /><input name="reference" placeholder="Bank bulk payment reference" required className="in-a" /><SubmitButton className="btn-a-primary w-full">Mark all paid</SubmitButton></form>
                <p className="mt-2 text-xs text-slate-500">Posts each payout to the seller statement and ledger once, and emails the sellers.</p>
              </Card>
            </>
          )}
          {["DRAFT", "APPROVED", "EXPORTED"].includes(b.status) && b.count > 0 && (
            <form action={cancelBatchAction}><input type="hidden" name="id" value={b.id} /><ConfirmButton message="Cancel this batch? Seller requests go back to the queue; scheduled balances are removed (sellers keep their balance).">Cancel batch</ConfirmButton></form>
          )}
        </div>
      </div>
    </>
  );
}
