import Link from "next/link";
import { db } from "@/lib/db";
import { requirePermission } from "@/lib/auth";
import { getSettings } from "@/lib/settings";
import { Badge, Card, PageHeader } from "@/components/admin/ui";
import FormShell from "@/components/admin/store/FormShell";
import { Toggle } from "@/components/admin/store/inputs";
import { saveSecurity } from "@/app/actions/admin/security";

export const metadata = { title: "Security" };

export default async function SecuritySettings() {
  const me = await requirePermission("settings");
  const s = await getSettings();
  const [staffTotal, staffOn, sellerTotal, sellerOn] = await Promise.all([
    db.user.count({ where: { role: { in: ["ADMIN", "STAFF"] }, disabled: false } }),
    db.user.count({ where: { role: { in: ["ADMIN", "STAFF"] }, disabled: false, totpEnabled: true } }),
    db.seller.count({ where: { status: "APPROVED" } }),
    db.seller.count({ where: { status: "APPROVED", user: { totpEnabled: true } } }),
  ]);
  const meOn = !!(await db.user.findUnique({ where: { id: me.id }, select: { totpEnabled: true } }))?.totpEnabled;
  return (
    <div>
      <PageHeader title="Security" back="/admin/settings" subtitle="Two-factor sign-in for the people who can move money and change your store" />
      <FormShell action={saveSecurity}>
        <Card title="Two-factor authentication (2FA)">
          <p className="mb-3 text-sm text-slate-600">Anyone can turn on 2FA from <Link href="/account/security" className="underline">Account → Security</Link> using an authenticator app. You can make it mandatory below: people without it are sent to set it up before they can use the admin or seller portal.</p>
          {!meOn && <p className="mb-3 rounded-lg bg-amber-50 p-3 text-sm text-amber-900">You haven&apos;t turned on 2FA yourself yet. <Link href="/account/security" className="font-semibold underline">Set it up first</Link> — if you require it for staff, you will be asked to.</p>}
          <Toggle name="requireStaff2fa" label="Require 2FA for all admin and staff accounts" help={`${staffOn} of ${staffTotal} staff accounts have it on.`} defaultChecked={s.security.requireStaff2fa} />
          <Toggle name="requireSeller2fa" label="Require 2FA for seller owners" help={`${sellerOn} of ${sellerTotal} approved sellers have it on. Recommended once sellers receive automatic payouts.`} defaultChecked={s.security.requireSeller2fa} />
          <div className="mt-3 flex gap-2"><Badge tone={staffOn === staffTotal ? "green" : "yellow"}>Staff {staffOn}/{staffTotal}</Badge><Badge tone={sellerOn === sellerTotal ? "green" : "gray"}>Sellers {sellerOn}/{sellerTotal}</Badge></div>
          <p className="mt-3 text-xs text-slate-500">Lost phone? Staff with the Staff permission can reset someone&apos;s 2FA from <Link href="/admin/settings/staff" className="underline">Staff &amp; permissions</Link> (staff) or the seller&apos;s page (sellers).</p>
        </Card>
      </FormShell>
    </div>
  );
}
