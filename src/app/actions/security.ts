"use server";
import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { requireUser, verifyPassword } from "@/lib/auth";
import { limitByIp } from "@/lib/rateLimit";
import { consumeRecoveryCode, decryptSecret, encryptSecret, generateRecoveryCodes, generateSecret, verifyTotp } from "@/lib/totp";
import { logActivity } from "@/lib/activity";

export type SecurityState = { error?: string; ok?: string; codes?: string[] } | undefined;

/** Step 1: create (or replace) an unconfirmed secret. 2FA stays off until a code is confirmed. */
export async function beginTotpSetup() {
  const user = await requireUser("/account/security");
  const u = await db.user.findUnique({ where: { id: user.id }, select: { totpEnabled: true } });
  if (u?.totpEnabled) return;
  await db.user.update({ where: { id: user.id }, data: { totpSecret: encryptSecret(generateSecret()), totpEnabled: false, totpRecovery: null } });
  revalidatePath("/account/security");
}

/** Step 2: confirm a code from the app → 2FA on, recovery codes shown once. */
export async function confirmTotpSetup(_: SecurityState, fd: FormData): Promise<SecurityState> {
  const user = await requireUser("/account/security");
  if (!(await limitByIp("2fa-setup", 10, 900, user.id))) return { error: "Too many attempts. Please wait a few minutes." };
  const u = await db.user.findUnique({ where: { id: user.id }, select: { totpSecret: true, totpEnabled: true } });
  if (!u?.totpSecret) return { error: "Start the setup first." };
  if (u.totpEnabled) return { error: "Two-factor authentication is already on." };
  const secret = decryptSecret(u.totpSecret);
  if (!secret || !verifyTotp(secret, String(fd.get("code") || ""))) return { error: "That code isn't right. Make sure your phone's clock is set automatically and try again." };
  const { codes, stored } = generateRecoveryCodes();
  await db.user.update({ where: { id: user.id }, data: { totpEnabled: true, totpRecovery: stored } });
  await logActivity(user, "security", "user", "Turned on two-factor authentication", user.id);
  return { ok: "Two-factor authentication is on.", codes };
}

async function checkSecondFactor(userId: string, code: string): Promise<boolean> {
  const u = await db.user.findUnique({ where: { id: userId }, select: { totpSecret: true, totpRecovery: true } });
  if (!u?.totpSecret) return false;
  const secret = decryptSecret(u.totpSecret);
  if (secret && verifyTotp(secret, code)) return true;
  const left = consumeRecoveryCode(u.totpRecovery, code);
  if (left === null) return false;
  await db.user.update({ where: { id: userId }, data: { totpRecovery: left } });
  return true;
}

/** Turning 2FA off needs the password and a current code (or a recovery code). */
export async function disableTotp(_: SecurityState, fd: FormData): Promise<SecurityState> {
  const user = await requireUser("/account/security");
  if (!(await limitByIp("2fa-disable", 10, 900, user.id))) return { error: "Too many attempts. Please wait a few minutes." };
  const full = await db.user.findUnique({ where: { id: user.id }, select: { password: true } });
  if (!full || !(await verifyPassword(String(fd.get("password") || ""), full.password))) return { error: "Password is incorrect." };
  if (!(await checkSecondFactor(user.id, String(fd.get("code") || "")))) return { error: "That code isn't right." };
  await db.user.update({ where: { id: user.id }, data: { totpEnabled: false, totpSecret: null, totpRecovery: null } });
  await logActivity(user, "security", "user", "Turned off two-factor authentication", user.id);
  revalidatePath("/account/security");
  return { ok: "Two-factor authentication is off." };
}

export async function regenerateRecoveryCodes(_: SecurityState, fd: FormData): Promise<SecurityState> {
  const user = await requireUser("/account/security");
  if (!(await limitByIp("2fa-codes", 10, 900, user.id))) return { error: "Too many attempts. Please wait a few minutes." };
  if (!(await checkSecondFactor(user.id, String(fd.get("code") || "")))) return { error: "That code isn't right." };
  const { codes, stored } = generateRecoveryCodes();
  await db.user.update({ where: { id: user.id }, data: { totpRecovery: stored } });
  return { ok: "New recovery codes created. The old ones no longer work.", codes };
}
