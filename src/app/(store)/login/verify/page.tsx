import Link from "next/link";
import { redirect } from "next/navigation";
import { readPending2fa } from "@/lib/auth";
import { LoginVerifyForm } from "@/components/security/TwoFactorForms";

export const metadata = { title: "Two-factor verification", robots: { index: false } };

export default async function LoginVerifyPage() {
  if (!(await readPending2fa())) redirect("/login");
  return (
    <div className="container-x max-w-md py-14">
      <div className="card p-8">
        <h1 className="text-2xl font-black">Two-factor verification</h1>
        <p className="mb-6 mt-1 text-sm text-slate-600">Enter the 6-digit code from your authenticator app to finish signing in.</p>
        <LoginVerifyForm />
        <p className="mt-4 text-center text-sm"><Link href="/login" className="text-brand-700 underline">Start again</Link></p>
      </div>
    </div>
  );
}
