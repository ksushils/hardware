import "server-only";
import { createHash, randomBytes } from "node:crypto";
import { db } from "./db";
import { getSettings, type StoreSettings } from "./settings";
import { sendEmail, btn } from "./mailer";
import { siteUrl } from "./site";
import { postPayoutSafe } from "./ledgerPosting";

/**
 * Payout automation.
 *
 * Flow: the schedule (or staff) creates a DRAFT batch of every seller whose available balance can be paid →
 * staff approve it → export a bank file (CSV/XLSX) and make the transfers → mark the batch paid with the
 * bank reference. Each payout posts to the seller statement and the ledger exactly once.
 *
 * Money is never held longer than needed: the only things that keep an available balance back are the
 * minimum payout, an explicit hold, a reserve percentage, a negative balance, or bank details that are
 * missing / unverified / being changed.
 */

export const BATCH_NOTE = "Created by payout batch";
const r2 = (n: number) => Math.round(n * 100) / 100;
const UAE_OFFSET_MS = 4 * 3600_000; // UTC+4, no daylight saving

// ---------------------------------------------------------------------------
// Eligibility (pure — unit-tested)
// ---------------------------------------------------------------------------

export type EligibilitySeller = {
  status: string;
  payoutHold: boolean;
  payoutHoldReason: string | null;
  iban: string | null;
  bankVerifiedAt: Date | null;
  pendingBankAt: Date | null;
  reservePercent: number | null;
};
export type EligibilityMoney = {
  /** Sum of the seller's transactions that are available now (can be negative). */
  availableTx: number;
  /** Sum of all the seller's transactions, including earnings still in the hold period. */
  totalTx: number;
  /** Payouts already requested/approved but not paid (not part of any batch). */
  openPayouts: number;
};
export type EligibilityConfig = { minPayout: number; reservePercent: number };
export type Eligibility = {
  eligible: boolean;
  /** New money to add in this batch (on top of open requests that get folded in). */
  amount: number;
  /** Amount kept back by the reserve. */
  reserve: number;
  /** Balance after reserve that can leave the marketplace (open requests + amount). */
  payable: number;
  negative: number; // > 0 when the seller owes the marketplace
  reasons: string[];
};

export function payoutEligibility(s: EligibilitySeller, m: EligibilityMoney, cfg: EligibilityConfig): Eligibility {
  const reasons: string[] = [];
  // never pay out money that later-dated refunds/adjustments will claw back
  const base = r2(Math.min(m.availableTx, m.totalTx));
  const negative = base < 0 ? r2(-base) : 0;
  const pct = Math.max(0, Math.min(100, s.reservePercent ?? cfg.reservePercent ?? 0));
  const reserve = base > 0 ? r2((base * pct) / 100) : 0;
  const payable = base > 0 ? r2(base - reserve) : 0;
  const amount = Math.max(0, r2(payable - m.openPayouts));

  if (s.status !== "APPROVED") reasons.push(s.status === "SUSPENDED" ? "Seller is suspended" : "Seller is not approved");
  if (s.payoutHold) reasons.push(`On hold${s.payoutHoldReason ? `: ${s.payoutHoldReason}` : ""}`);
  if (!s.iban) reasons.push("No bank account (IBAN) on file");
  else if (!s.bankVerifiedAt) reasons.push("Bank details not verified by staff yet");
  if (s.pendingBankAt) reasons.push("Bank details change waiting for confirmation/approval");
  if (negative > 0) reasons.push(`Negative balance AED ${negative} — recovered from future earnings`);
  else if (m.openPayouts <= 0 && amount < cfg.minPayout) reasons.push(amount > 0 ? `Below minimum payout (AED ${amount} of AED ${cfg.minPayout})` : "Nothing available to pay");

  return { eligible: reasons.length === 0 && (amount > 0 || m.openPayouts > 0), amount, reserve, payable, negative, reasons };
}

// ---------------------------------------------------------------------------
// Balances and candidates
// ---------------------------------------------------------------------------

export async function sellerMoney(sellerId: string, now = new Date()) {
  const [all, avail, open] = await Promise.all([
    db.sellerTransaction.aggregate({ where: { sellerId }, _sum: { amount: true } }),
    db.sellerTransaction.aggregate({ where: { sellerId, availableAt: { lte: now } }, _sum: { amount: true } }),
    db.payout.aggregate({ where: { sellerId, status: { in: ["REQUESTED", "APPROVED"] } }, _sum: { amount: true } }),
  ]);
  return { totalTx: r2(all._sum.amount ?? 0), availableTx: r2(avail._sum.amount ?? 0), openPayouts: r2(open._sum.amount ?? 0) };
}

/** What a seller sees: available to withdraw, reserved, on hold and why. */
export async function sellerPayoutStatus(sellerId: string, now = new Date()) {
  const [seller, money, s] = await Promise.all([db.seller.findUniqueOrThrow({ where: { id: sellerId } }), sellerMoney(sellerId, now), getSettings()]);
  const e = payoutEligibility(seller, money, { minPayout: s.marketplace.minPayout, reservePercent: s.payouts.reservePercent });
  return { ...e, money, withdrawable: e.amount, pending: r2(money.totalTx - money.availableTx), nextPayout: nextPayoutDate(now, s.payouts) };
}

export type Candidate = { sellerId: string; shopName: string; e: Eligibility; openIds: string[] };

/** Every approved/suspended seller with money, with the reason they are or aren't in the next batch. */
export async function payoutCandidates(now = new Date()): Promise<Candidate[]> {
  const s = await getSettings();
  const sellers = await db.seller.findMany({ where: { status: { in: ["APPROVED", "SUSPENDED"] } }, orderBy: { shopName: "asc" } });
  const out: Candidate[] = [];
  for (const seller of sellers) {
    const [money, open] = await Promise.all([
      sellerMoney(seller.id, now),
      db.payout.findMany({ where: { sellerId: seller.id, status: { in: ["REQUESTED", "APPROVED"] } }, select: { id: true, batchId: true } }),
    ]);
    if (money.totalTx === 0 && money.availableTx === 0 && !open.length) continue;
    // payouts already in another batch are not folded again
    const free = open.filter((p) => !p.batchId);
    const inBatches = open.length - free.length;
    const e = payoutEligibility(seller, money, { minPayout: s.marketplace.minPayout, reservePercent: s.payouts.reservePercent });
    if (inBatches) {
      e.reasons.push("Already in an open batch");
      e.eligible = false;
    }
    out.push({ sellerId: seller.id, shopName: seller.shopName, e, openIds: free.map((p) => p.id) });
  }
  return out;
}

// ---------------------------------------------------------------------------
// Batches
// ---------------------------------------------------------------------------

async function nextBatchNumber(now: Date) {
  const d = new Date(now.getTime() + UAE_OFFSET_MS);
  const prefix = `PB-${String(d.getUTCFullYear()).slice(2)}${String(d.getUTCMonth() + 1).padStart(2, "0")}${String(d.getUTCDate()).padStart(2, "0")}-`;
  const n = await db.payoutBatch.count({ where: { number: { startsWith: prefix } } });
  return prefix + String(n + 1).padStart(2, "0");
}

export async function recalcBatch(batchId: string) {
  const agg = await db.payout.aggregate({ where: { batchId }, _sum: { amount: true }, _count: true });
  return db.payoutBatch.update({ where: { id: batchId }, data: { total: r2(agg._sum.amount ?? 0), count: agg._count } });
}

/**
 * Creates a DRAFT batch of every eligible seller. Open seller requests are folded in; the rest of the
 * payable balance is added as a new payout. Returns null (and creates nothing) when nobody is eligible.
 */
export async function createPayoutBatch(opts: { createdBy: string; now?: Date; note?: string }) {
  const now = opts.now ?? new Date();
  const eligible = (await payoutCandidates(now)).filter((c) => c.e.eligible);
  if (!eligible.length) return null;
  const number = await nextBatchNumber(now);
  const batch = await db.payoutBatch.create({ data: { number, periodEnd: now, createdBy: opts.createdBy, note: opts.note ?? null } });
  for (const c of eligible) {
    const seller = await db.seller.findUniqueOrThrow({ where: { id: c.sellerId } });
    const snap = { ibanSnapshot: seller.iban, accountNameSnapshot: seller.accountName, bankNameSnapshot: seller.bankName };
    if (c.openIds.length) await db.payout.updateMany({ where: { id: { in: c.openIds }, batchId: null }, data: { batchId: batch.id, ...snap } });
    if (c.e.amount > 0) {
      await db.payout.create({ data: { sellerId: seller.id, amount: c.e.amount, status: "REQUESTED", method: "BANK_TRANSFER", batchId: batch.id, adminNote: `${BATCH_NOTE} ${number}`, ...snap } });
    }
  }
  return recalcBatch(batch.id);
}

const isBatchCreated = (p: { adminNote: string | null }) => !!p.adminNote?.startsWith(BATCH_NOTE);

/** Take one payout out of an unpaid batch: batch-created payouts are deleted, folded seller requests go back to the queue. */
export async function removePayoutFromBatch(payoutId: string) {
  const p = await db.payout.findUnique({ where: { id: payoutId }, include: { batch: true } });
  if (!p?.batch || !["DRAFT", "APPROVED"].includes(p.batch.status) || p.status === "PAID") return null;
  if (isBatchCreated(p)) await db.payout.delete({ where: { id: p.id } });
  else await db.payout.update({ where: { id: p.id }, data: { batchId: null, status: "REQUESTED" } });
  const b = await recalcBatch(p.batch.id);
  if (b.count === 0) await db.payoutBatch.update({ where: { id: b.id }, data: { status: "CANCELLED", note: [b.note, "All payouts removed"].filter(Boolean).join(" · ") } });
  return b;
}

/** Re-checks every seller in the batch; removes anyone who became ineligible (hold, bank change) since it was drafted. */
async function dropIneligible(batchId: string) {
  const payouts = await db.payout.findMany({ where: { batchId }, include: { seller: true } });
  const dropped: string[] = [];
  for (const p of payouts) {
    const s = p.seller;
    const why = s.payoutHold ? "on hold" : s.pendingBankAt ? "bank change pending" : !s.iban || s.iban !== p.ibanSnapshot ? "bank details changed" : s.status !== "APPROVED" ? `seller ${s.status.toLowerCase()}` : null;
    if (why) {
      await removePayoutFromBatch(p.id);
      dropped.push(`${s.shopName} (${why})`);
    }
  }
  return dropped;
}

export async function approveBatch(batchId: string, userId: string) {
  const b = await db.payoutBatch.findUnique({ where: { id: batchId } });
  if (!b || b.status !== "DRAFT") throw new Error("Only a draft batch can be approved.");
  const dropped = await dropIneligible(batchId);
  const fresh = await db.payoutBatch.findUniqueOrThrow({ where: { id: batchId } });
  if (fresh.status === "CANCELLED" || fresh.count === 0) return { batch: fresh, dropped };
  await db.payout.updateMany({ where: { batchId, status: "REQUESTED" }, data: { status: "APPROVED" } });
  const batch = await db.payoutBatch.update({ where: { id: batchId }, data: { status: "APPROVED", approvedBy: userId, approvedAt: new Date() } });
  return { batch, dropped };
}

export async function cancelBatch(batchId: string, note?: string) {
  const b = await db.payoutBatch.findUnique({ where: { id: batchId }, include: { payouts: true } });
  if (!b || !["DRAFT", "APPROVED", "EXPORTED"].includes(b.status)) throw new Error("This batch can't be cancelled.");
  if (b.payouts.some((p) => p.status === "PAID")) throw new Error("Some payouts in this batch are already paid.");
  for (const p of b.payouts) {
    if (isBatchCreated(p)) await db.payout.delete({ where: { id: p.id } });
    else await db.payout.update({ where: { id: p.id }, data: { batchId: null, status: "REQUESTED" } });
  }
  return db.payoutBatch.update({ where: { id: batchId }, data: { status: "CANCELLED", total: 0, count: 0, note: [b.note, note || "Cancelled"].filter(Boolean).join(" · ") } });
}

/** Bank file rows: one transfer per seller (payouts for the same seller are combined). */
export async function batchTransferRows(batchId: string) {
  const b = await db.payoutBatch.findUniqueOrThrow({ where: { id: batchId }, include: { payouts: { include: { seller: true }, orderBy: { requestedAt: "asc" } } } });
  const bySeller = new Map<string, { beneficiary: string; iban: string; bank: string; amount: number; reference: string; shop: string; email: string; payoutIds: string[] }>();
  for (const p of b.payouts) {
    const row = bySeller.get(p.sellerId) ?? {
      beneficiary: p.accountNameSnapshot || p.seller.accountName || p.seller.shopName, iban: p.ibanSnapshot || p.seller.iban || "", bank: p.bankNameSnapshot || p.seller.bankName || "",
      amount: 0, reference: `${b.number} ${p.seller.slug}`.slice(0, 35), shop: p.seller.shopName, email: p.seller.email, payoutIds: [],
    };
    row.amount = r2(row.amount + p.amount);
    row.payoutIds.push(p.id);
    bySeller.set(p.sellerId, row);
  }
  return { batch: b, rows: [...bySeller.values()] };
}

/** Spreadsheet-safe cell: stops = + - @ being run as formulas when the file is opened in Excel. */
export function csvCell(v: string | number) {
  let s = String(v ?? "");
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export const TRANSFER_HEADERS = ["Beneficiary name", "IBAN", "Bank", "Amount", "Currency", "Payment reference", "Shop", "Seller email", "Payout IDs"];

export function transferCsv(rows: Awaited<ReturnType<typeof batchTransferRows>>["rows"]) {
  const lines = [TRANSFER_HEADERS.join(",")];
  for (const r of rows) lines.push([r.beneficiary, r.iban, r.bank, r.amount.toFixed(2), "AED", r.reference, r.shop, r.email, r.payoutIds.join(" ")].map(csvCell).join(","));
  return lines.join("\r\n") + "\r\n";
}

export async function markBatchExported(batchId: string) {
  const b = await db.payoutBatch.findUnique({ where: { id: batchId } });
  if (!b || !["APPROVED", "EXPORTED"].includes(b.status)) throw new Error("Approve the batch before exporting the bank file.");
  if (b.status === "APPROVED") await db.payoutBatch.update({ where: { id: batchId }, data: { status: "EXPORTED", exportedAt: new Date() } });
}

/**
 * Marks one payout paid. Idempotent: a second call (double click, retry, batch + single) changes nothing,
 * and the seller statement + ledger entries are written exactly once.
 */
export async function markPayoutPaid(payoutId: string, reference: string, note?: string | null) {
  const res = await db.$transaction(async (tx) => {
    const p = await tx.payout.findUnique({ where: { id: payoutId }, include: { seller: true } });
    if (!p) throw new Error("Payout not found");
    if (p.status === "PAID") return { payout: p, already: true };
    if (!["REQUESTED", "APPROVED"].includes(p.status)) throw new Error(`Payout is ${p.status.toLowerCase()}`);
    const updated = await tx.payout.update({
      where: { id: p.id },
      data: {
        status: "PAID", reference, paidAt: new Date(), adminNote: note ?? p.adminNote,
        ibanSnapshot: p.ibanSnapshot ?? p.seller.iban, accountNameSnapshot: p.accountNameSnapshot ?? p.seller.accountName, bankNameSnapshot: p.bankNameSnapshot ?? p.seller.bankName,
      },
      include: { seller: true },
    });
    const exists = await tx.sellerTransaction.findFirst({ where: { payoutId: p.id, type: "PAYOUT" } });
    if (!exists) await tx.sellerTransaction.create({ data: { sellerId: p.sellerId, type: "PAYOUT", amount: -p.amount, payoutId: p.id, note: `Payout ${reference}` } });
    return { payout: updated, already: false };
  });
  if (!res.already) {
    await postPayoutSafe(payoutId); // ledger journal is idempotent on refId too
    const p = res.payout;
    await sendEmail(p.seller.email, `Payout of AED ${p.amount} sent`, `<p>We've transferred <b>AED ${p.amount}</b> to your bank account (${p.ibanSnapshot ?? p.seller.iban ?? "on file"}).</p><p>Reference: ${reference}</p>${btn(`${siteUrl()}/seller/payouts`, "View payouts")}`, "seller_payout_paid");
  }
  return res;
}

export async function markBatchPaid(batchId: string, reference: string) {
  const b = await db.payoutBatch.findUnique({ where: { id: batchId }, include: { payouts: true } });
  if (!b || !["APPROVED", "EXPORTED", "PAID"].includes(b.status)) throw new Error("Approve the batch first.");
  for (const p of b.payouts) if (p.status !== "PAID") await markPayoutPaid(p.id, reference);
  if (b.status !== "PAID") await db.payoutBatch.update({ where: { id: batchId }, data: { status: "PAID", paidAt: new Date() } });
  return db.payoutBatch.findUniqueOrThrow({ where: { id: batchId } });
}

// ---------------------------------------------------------------------------
// Schedule
// ---------------------------------------------------------------------------

type PayoutCfg = StoreSettings["payouts"];
const uae = (d: Date) => new Date(d.getTime() + UAE_OFFSET_MS); // read with getUTC* for UAE wall-clock values
const daysInMonth = (y: number, m: number) => new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
const weekIndex = (u: Date) => Math.floor((Date.UTC(u.getUTCFullYear(), u.getUTCMonth(), u.getUTCDate()) / 86400000 + 4) / 7); // weeks since 1970-01-01 (a Thursday) → stable bi-weekly parity

/** Is this UAE calendar day a payout day? */
export function isPayoutDay(now: Date, cfg: Pick<PayoutCfg, "schedule" | "weekday" | "monthDay">) {
  const u = uae(now);
  if (cfg.schedule === "MANUAL") return false;
  if (cfg.schedule === "MONTHLY") return u.getUTCDate() === Math.min(Math.max(1, cfg.monthDay), daysInMonth(u.getUTCFullYear(), u.getUTCMonth()));
  if (u.getUTCDay() !== cfg.weekday) return false;
  return cfg.schedule === "WEEKLY" || weekIndex(u) % 2 === 0;
}

/** Next payout day (UAE date, returned as a Date at 00:00 UAE), or null for manual. Today counts. */
export function nextPayoutDate(now: Date, cfg: Pick<PayoutCfg, "schedule" | "weekday" | "monthDay">): Date | null {
  if (cfg.schedule === "MANUAL") return null;
  const u = uae(now);
  for (let i = 0; i < 62; i++) {
    const day = new Date(Date.UTC(u.getUTCFullYear(), u.getUTCMonth(), u.getUTCDate() + i) - UAE_OFFSET_MS);
    if (isPayoutDay(day, cfg)) return day;
  }
  return null;
}

/** Called by the cron job. Creates at most one scheduled batch per payout day. */
export async function runPayoutSchedule(now = new Date()) {
  const s = await getSettings();
  const cfg = s.payouts;
  if (cfg.schedule === "MANUAL" || !cfg.autoCreateBatch) return { skipped: "manual" as const };
  if (!isPayoutDay(now, cfg)) return { skipped: "not-payout-day" as const };
  const u = uae(now);
  const dayStart = new Date(Date.UTC(u.getUTCFullYear(), u.getUTCMonth(), u.getUTCDate()) - UAE_OFFSET_MS);
  const already = await db.payoutBatch.findFirst({ where: { createdBy: "schedule", createdAt: { gte: dayStart } } });
  if (already) return { skipped: "already-created" as const, batch: already.number };
  const batch = await createPayoutBatch({ createdBy: "schedule", now, note: `Scheduled ${cfg.schedule.toLowerCase()} payout` });
  if (!batch) return { skipped: "nobody-eligible" as const };
  if (s.notifications.staffEmail) {
    await sendEmail(s.notifications.staffEmail, `Payout batch ${batch.number} ready to approve (AED ${batch.total})`, `<p>The scheduled payout batch <b>${batch.number}</b> has ${batch.count} payout(s) totalling <b>AED ${batch.total}</b>.</p><p>Review and approve it, then export the bank file.</p>${btn(`${siteUrl()}/admin/sellers/payouts/batches/${batch.id}`, "Review batch")}`, "staff_payout_batch");
  }
  return { created: batch.number, total: batch.total, count: batch.count };
}

// ---------------------------------------------------------------------------
// Bank-detail change controls
// ---------------------------------------------------------------------------

export const hashToken = (t: string) => createHash("sha256").update(t).digest("hex");
export const IBAN_RE = /^AE\d{21}$/;

/**
 * A seller changes bank details. The first IBAN is saved straight away (staff verify it before the first
 * payout). Replacing an existing IBAN creates a pending change: payouts pause, the seller confirms by an
 * emailed link (sent to the login email and the old contact email), and staff approve it after the cooldown.
 */
export async function requestBankChange(sellerId: string, input: { bankName: string; accountName: string; iban: string }) {
  const seller = await db.seller.findUniqueOrThrow({ where: { id: sellerId }, include: { user: { select: { email: true } } } });
  const iban = input.iban.replace(/\s/g, "").toUpperCase();
  const bankName = input.bankName.trim() || null, accountName = input.accountName.trim() || null;
  if (iban && !IBAN_RE.test(iban)) return { error: "IBAN must start with AE and be 23 characters" };
  const same = (seller.iban ?? "") === iban && (seller.bankName ?? null) === bankName && (seller.accountName ?? null) === accountName;
  if (same) return { status: "unchanged" as const };
  if (!seller.iban) {
    // first bank account: nothing to protect yet
    await db.seller.update({ where: { id: sellerId }, data: { bankName, accountName, iban: iban || null, bankVerifiedAt: null } });
    return { status: "saved" as const };
  }
  if (!iban) return { error: "You can't remove your bank account. Contact support to close your payouts." };
  if (seller.iban === iban) {
    // same account, only the bank/holder label changed: no money risk, apply directly
    await db.seller.update({ where: { id: sellerId }, data: { bankName, accountName } });
    return { status: "saved" as const };
  }
  const token = randomBytes(24).toString("base64url");
  await db.seller.update({ where: { id: sellerId }, data: { pendingBankName: bankName, pendingAccountName: accountName, pendingIban: iban, pendingBankAt: new Date(), pendingBankToken: hashToken(token) } });
  const s = await getSettings();
  const link = `${siteUrl()}/seller/settings/bank/confirm?token=${token}`;
  const masked = `${iban.slice(0, 4)} •••• ${iban.slice(-4)}`;
  const recipients = [...new Set([seller.user.email, seller.email].filter(Boolean))];
  for (const to of recipients) {
    await sendEmail(to, "Confirm your new payout bank account", `<p>Someone asked to change the payout bank account for <b>${seller.shopName}</b> to IBAN <b>${masked}</b>.</p><p>If this was you, confirm the change. Payouts pause until it is confirmed and reviewed (at least ${s.payouts.bankChangeCooldownHours} hours).</p>${btn(link, "Confirm bank change")}<p style="color:#b91c1c">If this wasn't you, don't click the link — change your password and contact us straight away.</p>`, "seller_bank_change_confirm");
  }
  if (s.notifications.staffEmail) await sendEmail(s.notifications.staffEmail, `Bank change requested: ${seller.shopName}`, `<p>${seller.shopName} asked to change their payout IBAN to ${masked}. Payouts are paused until it is confirmed and approved.</p>${btn(`${siteUrl()}/admin/sellers/${seller.id}`, "Review seller")}`, "staff_bank_change");
  return { status: "pending" as const };
}

export async function confirmBankChange(token: string) {
  if (!token) return null;
  const seller = await db.seller.findFirst({ where: { pendingBankToken: hashToken(token), pendingBankAt: { not: null } } });
  if (!seller) return null;
  return db.seller.update({ where: { id: seller.id }, data: { pendingBankToken: null } });
}

export async function cancelBankChange(sellerId: string) {
  await db.seller.update({ where: { id: sellerId }, data: { pendingBankName: null, pendingAccountName: null, pendingIban: null, pendingBankAt: null, pendingBankToken: null } });
}

export function bankChangeState(s: { pendingBankAt: Date | null; pendingBankToken: string | null }, cooldownHours: number, now = new Date()) {
  if (!s.pendingBankAt) return null;
  const readyAt = new Date(s.pendingBankAt.getTime() + cooldownHours * 3600_000);
  return { confirmed: !s.pendingBankToken, readyAt, cooldownOver: now >= readyAt, canApprove: !s.pendingBankToken && now >= readyAt };
}

export async function approveBankChange(sellerId: string, now = new Date()) {
  const [seller, s] = await Promise.all([db.seller.findUniqueOrThrow({ where: { id: sellerId } }), getSettings()]);
  const st = bankChangeState(seller, s.payouts.bankChangeCooldownHours, now);
  if (!st) throw new Error("No bank change pending.");
  if (!st.confirmed) throw new Error("The seller hasn't confirmed the change from their email yet.");
  if (!st.cooldownOver) throw new Error(`The cooldown ends ${st.readyAt.toLocaleString("en-AE", { timeZone: "Asia/Dubai" })}.`);
  // unpaid payouts still carry the old IBAN: take them out of open batches so they're re-drafted with the new one
  const open = await db.payout.findMany({ where: { sellerId, status: { in: ["REQUESTED", "APPROVED"] }, batchId: { not: null } } });
  for (const p of open) await removePayoutFromBatch(p.id);
  const updated = await db.seller.update({
    where: { id: sellerId },
    data: { bankName: seller.pendingBankName, accountName: seller.pendingAccountName, iban: seller.pendingIban, bankVerifiedAt: now, pendingBankName: null, pendingAccountName: null, pendingIban: null, pendingBankAt: null, pendingBankToken: null },
  });
  await sendEmail(seller.email, "Your new payout bank account is active", `<p>Your payout bank account was changed to IBAN ending ${seller.pendingIban?.slice(-4)}. Future payouts go to this account.</p>`, "seller_bank_change_approved");
  return updated;
}

export async function rejectBankChange(sellerId: string, reason?: string) {
  const seller = await db.seller.findUniqueOrThrow({ where: { id: sellerId } });
  await cancelBankChange(sellerId);
  await sendEmail(seller.email, "Bank account change declined", `<p>We didn't apply the requested change to your payout bank account.${reason ? ` Reason: ${reason}` : ""}</p><p>Payouts continue to your existing account.</p>`, "seller_bank_change_rejected");
}
