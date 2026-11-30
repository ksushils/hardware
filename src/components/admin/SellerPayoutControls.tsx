import { db } from "@/lib/db";
import { getSettings } from "@/lib/settings";
import { bankChangeState, sellerPayoutStatus } from "@/lib/payouts";
import { licenceState } from "@/lib/kyc";
import { Badge, Card } from "@/components/admin/ui";
import { ConfirmButton, SubmitButton } from "@/components/admin/client";
import { approveBankChangeAction, rejectBankChangeAction, setPayoutHold, setSellerReserve, verifyBankDetails } from "@/app/actions/admin/payouts";
import { resetUserTwoFactor } from "@/app/actions/admin/security";

const dubai = (d: Date) => d.toLocaleString("en-AE", { timeZone: "Asia/Dubai", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

/** Admin seller page: payout hold, reserve, bank verification and bank-change review, licence + 2FA status. */
export default async function SellerPayoutControls({ sellerId }: { sellerId: string }) {
  const [seller, s, st] = await Promise.all([
    db.seller.findUniqueOrThrow({ where: { id: sellerId }, include: { user: { select: { id: true, totpEnabled: true } } } }),
    getSettings(),
    sellerPayoutStatus(sellerId),
  ]);
  const change = bankChangeState(seller, s.payouts.bankChangeCooldownHours);
  const lic = licenceState(seller.tradeLicenseExpiry, new Date(), s.marketplace.licenceReminderDays);
  const sid = <input type="hidden" name="sellerId" value={seller.id} />;
  return (
    <Card title="Payouts & compliance">
      <div className="mb-3 flex flex-wrap gap-1.5">
        {st.eligible ? <Badge tone="green">In next payout: AED {st.amount}</Badge> : <Badge tone="yellow">Not in next payout</Badge>}
        {seller.payoutHold && <Badge tone="red">On hold</Badge>}
        {lic === "EXPIRED" ? <Badge tone="red">Licence expired</Badge> : lic === "EXPIRING" ? <Badge tone="yellow">Licence expiring</Badge> : lic === "MISSING" ? <Badge tone="gray">No licence expiry</Badge> : <Badge tone="green">Licence OK</Badge>}
        <Badge tone={seller.user.totpEnabled ? "green" : "gray"}>2FA {seller.user.totpEnabled ? "on" : "off"}</Badge>
      </div>
      {!st.eligible && st.reasons.length > 0 && <ul className="mb-3 list-disc ps-5 text-xs text-amber-800">{st.reasons.map((r) => <li key={r}>{r}</li>)}</ul>}
      {st.reserve > 0 && <p className="mb-3 text-xs text-slate-500">Reserve kept back: AED {st.reserve}</p>}

      <div className="space-y-4 text-sm">
        <div>
          <p className="mb-1 font-medium">Payout hold</p>
          {seller.payoutHold ? (
            <form action={setPayoutHold} className="space-y-1">{sid}<input type="hidden" name="hold" value="0" />
              <p className="text-xs text-red-700">Reason: {seller.payoutHoldReason}</p>
              <SubmitButton className="btn-a w-full">Release hold</SubmitButton>
            </form>
          ) : (
            <form action={setPayoutHold} className="flex gap-1">{sid}<input type="hidden" name="hold" value="1" />
              <input name="reason" placeholder="Reason (seller sees it)" className="in-a py-1" required />
              <SubmitButton className="btn-a-danger">Hold</SubmitButton>
            </form>
          )}
        </div>

        <form action={setSellerReserve}>{sid}
          <p className="mb-1 font-medium">Reserve %</p>
          <div className="flex gap-1">
            <input name="reservePercent" type="number" step="0.5" min={0} max={100} defaultValue={seller.reservePercent ?? ""} placeholder={`Default ${s.payouts.reservePercent}%`} className="in-a py-1" />
            <SubmitButton className="btn-a">Save</SubmitButton>
          </div>
        </form>

        <div>
          <p className="mb-1 font-medium">Bank account</p>
          <p className="text-xs">{seller.bankName ?? "—"} · {seller.accountName ?? ""}<br /><span className="font-mono">{seller.iban ?? "No IBAN"}</span></p>
          {seller.iban && (seller.bankVerifiedAt
            ? <p className="text-xs text-emerald-700">Verified {seller.bankVerifiedAt.toLocaleDateString("en-AE")}</p>
            : <form action={verifyBankDetails} className="mt-1">{sid}<ConfirmButton className="btn-a w-full" message="Confirm you checked the IBAN belongs to this seller's business (e.g. bank letter matching the trade licence name).">Mark bank details verified</ConfirmButton></form>)}
          {change && (
            <div className="mt-2 rounded-lg border border-amber-300 bg-amber-50 p-2 text-xs">
              <p className="font-semibold text-amber-900">Change requested {dubai(seller.pendingBankAt!)}</p>
              <p>{seller.pendingBankName} · {seller.pendingAccountName}<br /><span className="font-mono">{seller.pendingIban}</span></p>
              <p className="mt-1">{change.confirmed ? "✓ Confirmed by seller email" : "Waiting for the seller to confirm by email"} · {change.cooldownOver ? "cooldown over" : `cooldown until ${dubai(change.readyAt)}`}</p>
              <div className="mt-2 flex gap-1">
                <form action={approveBankChangeAction} className="flex-1">{sid}<SubmitButton className="btn-a-primary w-full" disabled={!change.canApprove}>Approve</SubmitButton></form>
                <form action={rejectBankChangeAction} className="flex-1">{sid}<SubmitButton className="btn-a-danger w-full">Reject</SubmitButton></form>
              </div>
            </div>
          )}
        </div>

        {seller.user.totpEnabled && (
          <form action={resetUserTwoFactor}><input type="hidden" name="id" value={seller.user.id} />
            <ConfirmButton className="btn-a w-full" message="Turn off two-factor authentication for this seller? Only do this after verifying their identity.">Reset seller&apos;s 2FA</ConfirmButton>
          </form>
        )}
      </div>
    </Card>
  );
}
