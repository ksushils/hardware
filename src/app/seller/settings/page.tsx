import { requireSeller } from "@/lib/sellerAuth";
import { PageHeader } from "@/components/admin/ui";
import ShopSettingsForm from "@/components/marketplace/ShopSettingsForm";
import SellerVatForm from "@/components/marketplace/SellerVatForm";
import { getSettings } from "@/lib/settings";
import { bankChangeState } from "@/lib/payouts";
import { cancelMyBankChange } from "@/app/actions/seller";

export const metadata = { title: "Shop settings" };

export default async function SellerSettings() {
  const { seller: s } = await requireSeller();
  let social: Record<string, string> = {};
  const change = bankChangeState(s, (await getSettings()).payouts.bankChangeCooldownHours);
  try { social = JSON.parse(s.social); } catch {}
  return (
    <>
      <PageHeader title="Shop settings" subtitle={`Public URL: /sellers/${s.slug}`} />
      {change && (
        <div className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900">
          <p>
            <b>Bank account change pending</b> to IBAN <span className="font-mono">{s.pendingIban?.slice(0, 4)} •••• {s.pendingIban?.slice(-4)}</span>.{" "}
            {change.confirmed ? "Confirmed — our team will review it" : "Click the confirmation link we emailed you"}{change.cooldownOver ? "." : ` (earliest approval ${change.readyAt.toLocaleString("en-AE", { timeZone: "Asia/Dubai", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}).`} Payouts are paused until then.
          </p>
          <form action={cancelMyBankChange}><button className="btn-a">Cancel change</button></form>
        </div>
      )}
      <ShopSettingsForm s={{
        shopName: s.shopName, email: s.email, phone: s.phone, address: s.address, about: s.about, aboutAr: s.aboutAr, returnPolicy: s.returnPolicy, shippingPolicy: s.shippingPolicy,
        bankName: s.bankName ?? "", accountName: s.accountName ?? "", iban: s.iban ?? "", flatShippingFee: s.flatShippingFee, freeShippingOver: s.freeShippingOver,
        vacationMode: s.vacationMode, vacationMessage: s.vacationMessage ?? "", vacationUntil: s.vacationUntil?.toISOString().slice(0, 10) ?? "", logoUrl: s.logoUrl, bannerUrl: s.bannerUrl, social,
      }} />
      <SellerVatForm v={{ vatRegistered: s.vatRegistered, trn: s.trn ?? "", resident: s.resident, trnVerified: !!s.trnVerifiedAt }} />
    </>
  );
}
