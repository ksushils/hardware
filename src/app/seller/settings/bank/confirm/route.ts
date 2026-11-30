import { NextResponse } from "next/server";
import { confirmBankChange } from "@/lib/payouts";
import { limitByIp } from "@/lib/rateLimit";
import { siteUrl } from "@/lib/site";

export const dynamic = "force-dynamic";

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
const page = (body: string) =>
  new NextResponse(
    `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>Confirm bank account</title>
<style>body{font-family:system-ui,sans-serif;background:#f8fafc;margin:0;padding:48px 16px;color:#0f172a}main{max-width:420px;margin:auto;background:#fff;border:1px solid #e2e8f0;border-radius:16px;padding:28px}button{background:#0f172a;color:#fff;border:0;border-radius:10px;padding:12px 18px;font-weight:600;cursor:pointer}a{color:#0f172a}</style></head><body><main>${body}</main></body></html>`,
    { headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store", "Referrer-Policy": "no-referrer" } },
  );

// GET only shows a button: email security scanners open links automatically, so confirming needs a real click (POST).
export async function GET(req: Request) {
  const token = new URL(req.url).searchParams.get("token") ?? "";
  if (!token) return page(`<h1>Link incomplete</h1><p>Open the full link from the email.</p>`);
  return page(`<h1>Confirm your new bank account</h1><p>Confirm that you asked to change the bank account your payouts are sent to. Our team reviews the change before the next payout.</p>
<form method="post"><input type="hidden" name="token" value="${esc(token)}"><button>Yes, I made this change</button></form>
<p style="font-size:14px;color:#b91c1c">Didn't ask for this? Don't confirm. Change your password and contact us.</p>`);
}

export async function POST(req: Request) {
  if (!(await limitByIp("bank-confirm", 10, 3600))) return page(`<h1>Too many attempts</h1><p>Please wait and try again.</p>`);
  const fd = await req.formData();
  const ok = await confirmBankChange(String(fd.get("token") ?? ""));
  if (!ok) return page(`<h1>Link not valid</h1><p>This link was already used, replaced by a newer change, or cancelled.</p><p><a href="${siteUrl()}/seller/settings">Open shop settings</a></p>`);
  return page(`<h1>Thanks — confirmed</h1><p>We'll review the new bank account and email you when it's active. Payouts resume after that.</p><p><a href="${siteUrl()}/seller/payouts">View payouts</a></p>`);
}
