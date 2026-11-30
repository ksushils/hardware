"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { requirePermission } from "@/lib/auth";
import { logActivity } from "@/lib/activity";
import { updateSettings } from "@/lib/settings";
import { approveBankChange, approveBatch, cancelBatch, createPayoutBatch, markBatchPaid, rejectBankChange, removePayoutFromBatch } from "@/lib/payouts";

type FS = { error?: string; ok?: string } | undefined;
const str = (fd: FormData, k: string) => String(fd.get(k) ?? "").trim();
const num = (fd: FormData, k: string, def: number) => {
  const raw = String(fd.get(k) ?? "");
  const v = Number(raw);
  return raw !== "" && Number.isFinite(v) ? v : def;
};
function back(path: string, q: Record<string, string> = {}): never {
  const p = new URLSearchParams(q).toString();
  redirect(p ? `${path}?${p}` : path);
}
const errMsg = (e: unknown) => (e instanceof Error ? e.message : "Something went wrong");
const LIST = "/admin/sellers/payouts";
const batchPath = (id: string) => `${LIST}/batches/${id}`;
function refresh() {
  revalidatePath("/admin/sellers", "layout");
  revalidatePath("/seller", "layout");
}

// ---- batches ----
export async function createBatchAction() {
  const user = await requirePermission("sellers");
  const b = await createPayoutBatch({ createdBy: user.id });
  if (!b) back(LIST, { error: "No seller is eligible for a payout right now — see the reasons under “Next payout run”." });
  await logActivity(user, "created", "payout_batch", `Created payout batch ${b.number} (${b.count} payouts, AED ${b.total})`, b.id);
  refresh();
  back(batchPath(b.id), { msg: `Draft batch ${b.number} created. Review it, then approve.` });
}

export async function approveBatchAction(fd: FormData) {
  const user = await requirePermission("sellers");
  const id = str(fd, "id");
  let msg = "";
  try {
    const { batch, dropped } = await approveBatch(id, user.id);
    msg = batch.status === "APPROVED" ? `Batch approved. Export the bank file next.` : "Every payout was removed, so the batch was cancelled.";
    if (dropped.length) msg += ` Removed: ${dropped.join(", ")}.`;
    await logActivity(user, "approved", "payout_batch", `Approved payout batch ${batch.number}`, id);
  } catch (e) {
    back(batchPath(id), { error: errMsg(e) });
  }
  refresh();
  back(batchPath(id), { msg });
}

export async function cancelBatchAction(fd: FormData) {
  const user = await requirePermission("sellers");
  const id = str(fd, "id");
  try {
    const b = await cancelBatch(id, str(fd, "note") || undefined);
    await logActivity(user, "cancelled", "payout_batch", `Cancelled payout batch ${b.number}`, id);
  } catch (e) {
    back(batchPath(id), { error: errMsg(e) });
  }
  refresh();
  back(batchPath(id), { msg: "Batch cancelled. Seller requests went back to the queue." });
}

export async function markBatchPaidAction(fd: FormData) {
  const user = await requirePermission("sellers");
  const id = str(fd, "id");
  const reference = str(fd, "reference");
  if (!reference) back(batchPath(id), { error: "Enter the bank transfer / bulk payment reference." });
  try {
    const b = await markBatchPaid(id, reference);
    await logActivity(user, "paid", "payout_batch", `Marked payout batch ${b.number} paid (ref ${reference})`, id);
  } catch (e) {
    back(batchPath(id), { error: errMsg(e) });
  }
  refresh();
  back(batchPath(id), { msg: "Batch marked paid. Sellers were emailed." });
}

export async function removeFromBatchAction(fd: FormData) {
  const user = await requirePermission("sellers");
  const batchId = str(fd, "batchId");
  const b = await removePayoutFromBatch(str(fd, "payoutId"));
  if (!b) back(batchPath(batchId), { error: "That payout can't be removed now." });
  await logActivity(user, "updated", "payout_batch", `Removed a payout from batch ${b.number}`, batchId);
  refresh();
  back(batchPath(batchId), { msg: "Removed from the batch." });
}

// ---- seller payout controls ----
export async function setPayoutHold(fd: FormData) {
  const user = await requirePermission("sellers");
  const id = str(fd, "sellerId");
  const hold = str(fd, "hold") === "1";
  const reason = str(fd, "reason");
  if (hold && !reason) back(`/admin/sellers/${id}`, { error: "Give a reason for the hold (the seller sees it)." });
  await db.seller.update({ where: { id }, data: { payoutHold: hold, payoutHoldReason: hold ? reason : null } });
  await logActivity(user, "updated", "seller", hold ? `Put payouts on hold: ${reason}` : "Released payout hold", id);
  refresh();
  back(`/admin/sellers/${id}`, { msg: hold ? "Payouts on hold." : "Payout hold released." });
}

export async function setSellerReserve(fd: FormData) {
  const user = await requirePermission("sellers");
  const id = str(fd, "sellerId");
  const raw = str(fd, "reservePercent");
  const v = raw === "" ? null : Number(raw);
  if (v !== null && !(v >= 0 && v <= 100)) back(`/admin/sellers/${id}`, { error: "Reserve must be between 0 and 100%." });
  await db.seller.update({ where: { id }, data: { reservePercent: v } });
  await logActivity(user, "updated", "seller", v === null ? "Reserve set to marketplace default" : `Reserve set to ${v}%`, id);
  refresh();
  back(`/admin/sellers/${id}`, { msg: "Reserve saved." });
}

export async function verifyBankDetails(fd: FormData) {
  const user = await requirePermission("sellers");
  const id = str(fd, "sellerId");
  const s = await db.seller.findUnique({ where: { id } });
  if (!s?.iban) back(`/admin/sellers/${id}`, { error: "No IBAN to verify." });
  await db.seller.update({ where: { id }, data: { bankVerifiedAt: new Date() } });
  await logActivity(user, "updated", "seller", `Verified bank details (IBAN …${s.iban.slice(-4)})`, id);
  refresh();
  back(`/admin/sellers/${id}`, { msg: "Bank details marked as verified." });
}

export async function approveBankChangeAction(fd: FormData) {
  const user = await requirePermission("sellers");
  const id = str(fd, "sellerId");
  try {
    const s = await approveBankChange(id);
    await logActivity(user, "approved", "seller", `Approved bank change (IBAN …${s.iban?.slice(-4)})`, id);
  } catch (e) {
    back(`/admin/sellers/${id}`, { error: errMsg(e) });
  }
  refresh();
  back(`/admin/sellers/${id}`, { msg: "New bank account approved." });
}

export async function rejectBankChangeAction(fd: FormData) {
  const user = await requirePermission("sellers");
  const id = str(fd, "sellerId");
  await rejectBankChange(id, str(fd, "reason") || undefined);
  await logActivity(user, "rejected", "seller", "Rejected bank change", id);
  refresh();
  back(`/admin/sellers/${id}`, { msg: "Bank change rejected." });
}

// ---- settings ----
export async function savePayoutSettings(_: FS, fd: FormData): Promise<FS> {
  const user = await requirePermission("settings");
  const schedule = str(fd, "schedule");
  if (!["WEEKLY", "BIWEEKLY", "MONTHLY", "MANUAL"].includes(schedule)) return { error: "Choose a schedule." };
  const provider = str(fd, "provider") || "MANUAL_BANK_TRANSFER";
  if (!["MANUAL_BANK_TRANSFER", "STRIPE_CONNECT", "TAP"].includes(provider)) return { error: "Unknown provider." };
  if (provider !== "MANUAL_BANK_TRANSFER") return { error: "Only bank transfer is available today. Stripe Connect and Tap are coming later." };
  const reservePercent = num(fd, "reservePercent", 0);
  if (reservePercent < 0 || reservePercent > 100) return { error: "Reserve must be between 0 and 100%." };
  const cooldown = num(fd, "bankChangeCooldownHours", 72);
  if (cooldown < 0 || cooldown > 720) return { error: "Cooldown must be between 0 and 720 hours." };
  const reminderDays = num(fd, "licenceReminderDays", 30);
  if (reminderDays < 1 || reminderDays > 180) return { error: "Reminder days must be between 1 and 180." };
  await updateSettings({
    payouts: {
      schedule, weekday: Math.max(0, Math.min(6, Math.round(num(fd, "weekday", 1)))), monthDay: Math.max(1, Math.min(31, Math.round(num(fd, "monthDay", 1)))),
      autoCreateBatch: fd.get("autoCreateBatch") === "on", reservePercent, bankChangeCooldownHours: cooldown, provider,
    },
    marketplace: { licenceReminderDays: Math.round(reminderDays), suspendOnLicenceExpiry: fd.get("suspendOnLicenceExpiry") === "on" },
  });
  await logActivity(user, "updated", "settings", "Updated payout settings");
  revalidatePath("/admin/settings/payouts");
  return { ok: "Settings saved." };
}
