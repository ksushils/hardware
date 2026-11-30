"use client";
import { startTransition, useActionState } from "react";
import { verifyTwoFactor } from "@/app/actions/auth";
import { confirmTotpSetup, disableTotp, regenerateRecoveryCodes, type SecurityState } from "@/app/actions/security";
import { useFormAction } from "@/hooks/useFormAction";

function useSec(fn: (s: SecurityState, fd: FormData) => Promise<SecurityState>) {
  const [state, dispatch, pending] = useActionState(fn, undefined);
  const onSubmit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    startTransition(() => dispatch(fd));
  };
  return { state, pending, onSubmit };
}

const Msg = ({ s }: { s: SecurityState }) => (
  <>
    {s?.error && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700" role="alert">{s.error}</p>}
    {s?.ok && <p className="rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-700">{s.ok}</p>}
  </>
);

function RecoveryCodes({ codes }: { codes: string[] }) {
  return (
    <div className="rounded-xl border border-amber-300 bg-amber-50 p-4">
      <p className="text-sm font-semibold text-amber-900">Save these recovery codes now — they are shown only once.</p>
      <p className="mb-3 text-xs text-amber-800">Each code works once, if you lose your phone. Store them in a password manager or print them.</p>
      <ul className="grid grid-cols-2 gap-1 font-mono text-sm" dir="ltr">{codes.map((c) => <li key={c}>{c}</li>)}</ul>
      <button type="button" className="btn-outline mt-3 text-sm" onClick={() => navigator.clipboard?.writeText(codes.join("\n"))}>Copy codes</button>
      <a href="/account/security" className="ms-3 text-sm font-semibold text-brand-700 underline">I&apos;ve saved them</a>
    </div>
  );
}

const codeInput = (label = "6-digit code from your app") => (
  <label className="block"><span className="label">{label}</span><input name="code" inputMode="numeric" autoComplete="one-time-code" required className="input font-mono tracking-widest" dir="ltr" /></label>
);

export function LoginVerifyForm() {
  const { state, pending, formProps } = useFormAction(verifyTwoFactor);
  return (
    <form {...formProps} className="space-y-4">
      <label className="block"><span className="label">Authentication code</span><input name="code" inputMode="numeric" autoComplete="one-time-code" autoFocus required className="input font-mono tracking-widest" dir="ltr" placeholder="123456" /></label>
      <p className="text-xs text-slate-500">Open your authenticator app. Lost your phone? Enter one of your recovery codes instead.</p>
      {state?.error && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700" role="alert">{state.error}</p>}
      <button className="btn-primary w-full" disabled={pending}>{pending ? "Checking…" : "Verify"}</button>
    </form>
  );
}

export function ConfirmSetupForm() {
  const { state, pending, onSubmit } = useSec(confirmTotpSetup);
  if (state?.codes) return <div className="space-y-3"><Msg s={{ ok: state.ok }} /><RecoveryCodes codes={state.codes} /></div>;
  return (
    <form onSubmit={onSubmit} className="max-w-xs space-y-3">
      {codeInput()}
      <Msg s={state} />
      <button className="btn-primary" disabled={pending}>{pending ? "Checking…" : "Turn on"}</button>
    </form>
  );
}

export function DisableForm() {
  const { state, pending, onSubmit } = useSec(disableTotp);
  return (
    <form onSubmit={onSubmit} className="max-w-xs space-y-3">
      <label className="block"><span className="label">Password</span><input name="password" type="password" required className="input" autoComplete="current-password" /></label>
      {codeInput("Code from your app (or a recovery code)")}
      <Msg s={state} />
      <button className="btn-outline text-red-700" disabled={pending}>{pending ? "Working…" : "Turn off two-factor"}</button>
    </form>
  );
}

export function RegenerateCodesForm() {
  const { state, pending, onSubmit } = useSec(regenerateRecoveryCodes);
  if (state?.codes) return <RecoveryCodes codes={state.codes} />;
  return (
    <form onSubmit={onSubmit} className="max-w-xs space-y-3">
      {codeInput("Code from your app")}
      <Msg s={state} />
      <button className="btn-outline" disabled={pending}>{pending ? "Working…" : "Create new recovery codes"}</button>
    </form>
  );
}
