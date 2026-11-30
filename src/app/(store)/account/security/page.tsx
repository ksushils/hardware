import QRCode from "qrcode";
import { requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { getSettings } from "@/lib/settings";
import { decryptSecret, otpauthUri, recoveryCodesLeft } from "@/lib/totp";
import { beginTotpSetup } from "@/app/actions/security";
import { ConfirmSetupForm, DisableForm, RegenerateCodesForm } from "@/components/security/TwoFactorForms";

export const metadata = { title: "Security", robots: { index: false } };

export default async function SecurityPage({ searchParams }: { searchParams: Promise<{ required?: string }> }) {
  const user = await requireUser("/account/security");
  const { required } = await searchParams;
  const [u, s] = await Promise.all([
    db.user.findUnique({ where: { id: user.id }, select: { totpEnabled: true, totpSecret: true, totpRecovery: true } }),
    getSettings(),
  ]);
  const enabled = !!u?.totpEnabled;
  const pendingSecret = !enabled && u?.totpSecret ? decryptSecret(u.totpSecret) : null;
  const qr = pendingSecret ? await QRCode.toDataURL(otpauthUri(pendingSecret, user.email, s.storeName), { margin: 1, width: 200 }) : null;
  return (
    <div className="space-y-5">
      <h2 className="text-xl font-bold">Security</h2>
      {required && !enabled && (
        <p className="rounded-xl border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">
          {required === "seller" ? "The marketplace requires seller accounts to use two-factor authentication." : "Two-factor authentication is required for staff accounts."} Set it up below to continue.
        </p>
      )}
      <section className="card p-6">
        <div className="mb-4 flex items-center justify-between gap-3">
          <div>
            <h3 className="font-bold">Two-factor authentication</h3>
            <p className="text-sm text-slate-600">After your password, sign-in asks for a code from an authenticator app (Google Authenticator, Microsoft Authenticator, 1Password…).</p>
          </div>
          <span className={`shrink-0 rounded-full px-3 py-1 text-xs font-semibold ${enabled ? "bg-emerald-100 text-emerald-800" : "bg-slate-100 text-slate-600"}`}>{enabled ? "On" : "Off"}</span>
        </div>
        {enabled ? (
          <div className="grid gap-6 md:grid-cols-2">
            <div>
              <h4 className="mb-1 text-sm font-semibold">Recovery codes</h4>
              <p className="mb-3 text-sm text-slate-600">{recoveryCodesLeft(u?.totpRecovery ?? null)} unused codes left.</p>
              <RegenerateCodesForm />
            </div>
            <div>
              <h4 className="mb-3 text-sm font-semibold">Turn off</h4>
              <DisableForm />
            </div>
          </div>
        ) : pendingSecret && qr ? (
          <div className="grid gap-6 md:grid-cols-[220px_1fr]">
            <div>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={qr} alt="QR code for your authenticator app" width={200} height={200} className="rounded-lg border" />
              <p className="mt-2 text-xs text-slate-500">Can&apos;t scan? Enter this key:</p>
              <p className="break-all font-mono text-xs" dir="ltr">{pendingSecret.match(/.{1,4}/g)?.join(" ")}</p>
            </div>
            <div>
              <ol className="mb-4 list-decimal space-y-1 ps-5 text-sm text-slate-700">
                <li>Scan the QR code with your authenticator app.</li>
                <li>Enter the 6-digit code it shows.</li>
                <li>Save the recovery codes you get next.</li>
              </ol>
              <ConfirmSetupForm />
            </div>
          </div>
        ) : (
          <form action={beginTotpSetup}><button className="btn-primary">Set up two-factor authentication</button></form>
        )}
      </section>
    </div>
  );
}
