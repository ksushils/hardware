import { afterAll, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({ emails: [] as { to: string; subject: string; html: string }[], posted: [] as string[] }));
vi.mock("@/lib/auth", () => ({ getUser: async () => null }));
vi.mock("@/lib/mailer", () => ({ sendEmail: async (to: string, subject: string, html: string) => { h.emails.push({ to, subject, html }); }, btn: (href: string) => `<a href="${href}">x</a>` }));
// Ledger journals are covered by ledger.test.ts; here we only check payouts post exactly once (and leave no unbalanced rows behind).
vi.mock("@/lib/ledgerPosting", () => ({ postPayoutSafe: async (id: string) => { h.posted.push(id); } }));

const { db } = await import("@/lib/db");
const P = await import("@/lib/payouts");
const K = await import("@/lib/kyc");
const { makeSeller } = await import("./helpers/factories");

const originalSettings = await db.setting.findUnique({ where: { key: "store" } });
const batchIds: string[] = [];
const sellerIds: string[] = [];
const cfg = { minPayout: 100, reservePercent: 0 };
const base = { status: "APPROVED", payoutHold: false, payoutHoldReason: null, iban: "AE070331234567890123456", bankVerifiedAt: new Date(), pendingBankAt: null, reservePercent: null };
const past = new Date(Date.now() - 86400_000), future = new Date(Date.now() + 30 * 86400_000);

async function seller(extra: Record<string, unknown> = {}, available = 0, pending = 0) {
  const s = await makeSeller();
  sellerIds.push(s.id);
  await db.seller.update({ where: { id: s.id }, data: { iban: "AE070331234567890123456", accountName: s.shopName, bankName: "Test Bank", bankVerifiedAt: new Date(), ...extra } });
  if (available) await db.sellerTransaction.create({ data: { sellerId: s.id, type: "ADJUSTMENT", amount: available, availableAt: past, note: "test" } });
  if (pending) await db.sellerTransaction.create({ data: { sellerId: s.id, type: "ADJUSTMENT", amount: pending, availableAt: future, note: "test" } });
  return db.seller.findUniqueOrThrow({ where: { id: s.id } });
}

afterAll(async () => {
  // remove everything this file created so ledger reconciliation in other test files isn't affected
  const batches = await db.payoutBatch.findMany({ where: { id: { in: batchIds } }, include: { payouts: true } });
  const payoutIds = batches.flatMap((b) => b.payouts.map((p) => p.id));
  await db.sellerTransaction.deleteMany({ where: { OR: [{ sellerId: { in: sellerIds } }, { payoutId: { in: payoutIds } }] } });
  await db.payout.deleteMany({ where: { OR: [{ sellerId: { in: sellerIds } }, { id: { in: payoutIds } }] } });
  await db.payoutBatch.deleteMany({ where: { id: { in: batchIds } } });
  if (originalSettings) await db.setting.update({ where: { key: "store" }, data: { value: originalSettings.value } });
  else await db.setting.deleteMany({ where: { key: "store" } });
});

describe("payout eligibility (pure)", () => {
  it("pays the available balance and explains every exclusion", () => {
    expect(P.payoutEligibility(base, { availableTx: 500, totalTx: 700, openPayouts: 0 }, cfg)).toMatchObject({ eligible: true, amount: 500, reserve: 0 });
    expect(P.payoutEligibility({ ...base, payoutHold: true, payoutHoldReason: "Chargeback" }, { availableTx: 500, totalTx: 500, openPayouts: 0 }, cfg).reasons).toContain("On hold: Chargeback");
    expect(P.payoutEligibility({ ...base, iban: null }, { availableTx: 500, totalTx: 500, openPayouts: 0 }, cfg).eligible).toBe(false);
    expect(P.payoutEligibility({ ...base, bankVerifiedAt: null }, { availableTx: 500, totalTx: 500, openPayouts: 0 }, cfg).reasons[0]).toMatch(/not verified/);
    expect(P.payoutEligibility({ ...base, pendingBankAt: new Date() }, { availableTx: 500, totalTx: 500, openPayouts: 0 }, cfg).eligible).toBe(false);
    expect(P.payoutEligibility({ ...base, status: "SUSPENDED" }, { availableTx: 500, totalTx: 500, openPayouts: 0 }, cfg).eligible).toBe(false);
    const neg = P.payoutEligibility(base, { availableTx: -80, totalTx: -80, openPayouts: 0 }, cfg);
    expect(neg).toMatchObject({ eligible: false, negative: 80, amount: 0 });
    expect(P.payoutEligibility(base, { availableTx: 60, totalTx: 60, openPayouts: 0 }, cfg).reasons[0]).toMatch(/Below minimum/);
  });

  it("applies the reserve (seller override beats default) and never pays money later refunds claw back", () => {
    expect(P.payoutEligibility(base, { availableTx: 1000, totalTx: 1000, openPayouts: 0 }, { minPayout: 100, reservePercent: 10 })).toMatchObject({ amount: 900, reserve: 100 });
    expect(P.payoutEligibility({ ...base, reservePercent: 25 }, { availableTx: 1000, totalTx: 1000, openPayouts: 0 }, { minPayout: 100, reservePercent: 10 })).toMatchObject({ amount: 750, reserve: 250 });
    // a future-dated refund of 300 is pending: only 700 can leave
    expect(P.payoutEligibility(base, { availableTx: 1000, totalTx: 700, openPayouts: 0 }, cfg).amount).toBe(700);
  });

  it("folds open requests: tops up only the remainder, even below the minimum", () => {
    expect(P.payoutEligibility(base, { availableTx: 450, totalTx: 450, openPayouts: 400 }, cfg)).toMatchObject({ eligible: true, amount: 50 });
    expect(P.payoutEligibility(base, { availableTx: 400, totalTx: 400, openPayouts: 400 }, cfg)).toMatchObject({ eligible: true, amount: 0 });
  });
});

describe("payout schedule", () => {
  const at = (iso: string) => new Date(`${iso}T06:00:00Z`); // 10:00 UAE
  it("knows payout days in UAE time", () => {
    expect(P.isPayoutDay(at("2026-11-30"), { schedule: "WEEKLY", weekday: 1, monthDay: 1 })).toBe(true); // Monday
    expect(P.isPayoutDay(at("2026-12-01"), { schedule: "WEEKLY", weekday: 1, monthDay: 1 })).toBe(false);
    expect(P.isPayoutDay(new Date("2026-11-29T21:00:00Z"), { schedule: "WEEKLY", weekday: 1, monthDay: 1 })).toBe(true); // Sun 21:00 UTC = Mon 01:00 UAE
    const bi = { schedule: "BIWEEKLY" as const, weekday: 1, monthDay: 1 };
    expect([P.isPayoutDay(at("2026-11-30"), bi), P.isPayoutDay(at("2026-12-07"), bi), P.isPayoutDay(at("2026-12-14"), bi)]).toEqual([true, false, true]);
    expect(P.isPayoutDay(at("2027-02-28"), { schedule: "MONTHLY", weekday: 1, monthDay: 31 })).toBe(true); // clamps to last day
    expect(P.isPayoutDay(at("2026-11-30"), { schedule: "MANUAL", weekday: 1, monthDay: 30 })).toBe(false);
  });
  it("finds the next payout day", () => {
    expect(P.nextPayoutDate(at("2026-12-01"), { schedule: "WEEKLY", weekday: 1, monthDay: 1 })?.toISOString()).toBe("2026-12-06T20:00:00.000Z"); // Mon 7 Dec 00:00 UAE
    expect(P.nextPayoutDate(at("2026-12-01"), { schedule: "MANUAL", weekday: 1, monthDay: 1 })).toBeNull();
  });
});

describe("bank file", () => {
  it("neutralises spreadsheet formulas", () => {
    expect(P.csvCell("=HYPERLINK(1)")).toBe("'=HYPERLINK(1)");
    expect(P.csvCell("-5")).toBe("'-5");
    expect(P.csvCell('a,"b"')).toBe('"a,""b"""');
    expect(P.csvCell("Shop LLC")).toBe("Shop LLC");
  });
});

describe("payout batches", () => {
  it("drafts, approves, exports and pays a batch exactly once", async () => {
    const a = await seller({}, 500, 200);
    const held = await seller({ payoutHold: true, payoutHoldReason: "Dispute" }, 500);
    const unverified = await seller({ bankVerifiedAt: null }, 500);
    const negative = await seller({}, -40);
    const small = await seller({}, 60);
    const withReq = await seller({}, 450);
    const req = await db.payout.create({ data: { sellerId: withReq.id, amount: 400, status: "REQUESTED" } });
    const reserved = await seller({ reservePercent: 10 }, 1000);
    const later = await seller({}, 300); // put on hold after drafting

    const cands = await P.payoutCandidates();
    const why = (id: string) => cands.find((c) => c.sellerId === id)!.e;
    expect(why(held.id).reasons.join()).toMatch(/Dispute/);
    expect(why(unverified.id).eligible).toBe(false);
    expect(why(negative.id).negative).toBe(40);
    expect(why(small.id).eligible).toBe(false);

    const b = await P.createPayoutBatch({ createdBy: "test" });
    expect(b).not.toBeNull();
    batchIds.push(b!.id);
    expect(b!.number).toMatch(/^PB-\d{6}-\d{2}$/);
    const mine = await db.payout.findMany({ where: { batchId: b!.id, sellerId: { in: sellerIds } } });
    const amt = (id: string) => mine.filter((p) => p.sellerId === id).reduce((s, p) => s + p.amount, 0);
    expect(amt(a.id)).toBe(500); // pending 200 stays in the hold period
    expect(amt(withReq.id)).toBe(450); // request 400 folded + 50 top-up
    expect(mine.find((p) => p.id === req.id)?.batchId).toBe(b!.id);
    expect(amt(reserved.id)).toBe(900);
    expect([held, unverified, negative, small].some((s) => amt(s.id) > 0)).toBe(false);
    expect(mine.every((p) => p.ibanSnapshot === "AE070331234567890123456")).toBe(true);

    // sellers already in an open batch are not drafted again
    const again = await P.createPayoutBatch({ createdBy: "test" });
    if (again) {
      batchIds.push(again.id);
      expect(await db.payout.count({ where: { batchId: again.id, sellerId: { in: sellerIds } } })).toBe(0);
    }

    // seller manual withdrawals can't double-dip: their available balance is now reserved by the batch
    expect((await P.sellerPayoutStatus(a.id)).withdrawable).toBe(0);

    await db.seller.update({ where: { id: later.id }, data: { payoutHold: true, payoutHoldReason: "KYC check" } });
    const { batch: approved, dropped } = await P.approveBatch(b!.id, "approver");
    expect(approved.status).toBe("APPROVED");
    expect(dropped.join()).toMatch(/on hold/);
    expect(await db.payout.count({ where: { batchId: b!.id, sellerId: later.id } })).toBe(0);
    expect(await db.payout.count({ where: { batchId: b!.id, status: { not: "APPROVED" } } })).toBe(0);

    await P.markBatchExported(b!.id);
    const { rows } = await P.batchTransferRows(b!.id);
    const row = rows.find((r) => r.payoutIds.includes(req.id))!;
    expect(row.amount).toBe(450); // one transfer per seller
    expect(row.payoutIds).toHaveLength(2);
    const csv = P.transferCsv(rows);
    expect(csv.split("\r\n")[0]).toBe(P.TRANSFER_HEADERS.join(","));

    await P.markBatchPaid(b!.id, "BULK-001");
    await P.markBatchPaid(b!.id, "BULK-001"); // retry / double click
    const paid = await db.payout.findMany({ where: { batchId: b!.id } });
    expect(paid.every((p) => p.status === "PAID" && p.reference === "BULK-001")).toBe(true);
    for (const p of paid) {
      expect(await db.sellerTransaction.count({ where: { payoutId: p.id, type: "PAYOUT" } })).toBe(1);
      expect(h.posted.filter((x) => x === p.id)).toHaveLength(1);
    }
    expect((await P.markPayoutPaid(paid[0].id, "OTHER")).already).toBe(true);
    expect((await db.payoutBatch.findUniqueOrThrow({ where: { id: b!.id } })).status).toBe("PAID");
    expect((await P.sellerMoney(a.id)).availableTx).toBe(0);
    await expect(P.cancelBatch(b!.id)).rejects.toThrow();
  });

  it("cancelling returns seller requests to the queue and drops scheduled amounts", async () => {
    const s = await seller({}, 700);
    const req = await db.payout.create({ data: { sellerId: s.id, amount: 200, status: "REQUESTED" } });
    const b = (await P.createPayoutBatch({ createdBy: "test" }))!;
    batchIds.push(b.id);
    const topup = await db.payout.findFirstOrThrow({ where: { batchId: b.id, sellerId: s.id, id: { not: req.id } } });
    expect(topup.amount).toBe(500);
    await P.cancelBatch(b.id, "test");
    expect(await db.payout.findUnique({ where: { id: topup.id } })).toBeNull();
    expect(await db.payout.findUniqueOrThrow({ where: { id: req.id } })).toMatchObject({ batchId: null, status: "REQUESTED" });
    expect((await db.payoutBatch.findUniqueOrThrow({ where: { id: b.id } })).status).toBe("CANCELLED");
  });

  it("removing the last payout cancels the batch", async () => {
    const s = await seller({}, 300);
    const b = (await P.createPayoutBatch({ createdBy: "test" }))!;
    batchIds.push(b.id);
    const ps = await db.payout.findMany({ where: { batchId: b.id } });
    for (const p of ps) await P.removePayoutFromBatch(p.id);
    expect((await db.payoutBatch.findUniqueOrThrow({ where: { id: b.id } })).status).toBe("CANCELLED");
    expect(await db.payout.count({ where: { sellerId: s.id } })).toBe(0);
  });

  it("the schedule creates at most one batch per payout day", async () => {
    await seller({}, 250);
    const monday = new Date("2026-11-30T06:00:00Z");
    const r1 = await P.runPayoutSchedule(monday);
    if ("created" in r1) {
      const created = await db.payoutBatch.findUniqueOrThrow({ where: { number: r1.created } });
      batchIds.push(created.id);
    }
    const r2 = await P.runPayoutSchedule(monday);
    expect(r2).toMatchObject({ skipped: "already-created" });
    expect(await P.runPayoutSchedule(new Date("2026-12-01T06:00:00Z"))).toMatchObject({ skipped: "not-payout-day" });
  });
});

describe("bank-detail change controls", () => {
  it("first IBAN saves directly; replacing it needs email confirmation, cooldown and staff approval", async () => {
    const s = await seller({ iban: null, bankVerifiedAt: null }, 400);
    expect(await P.requestBankChange(s.id, { bankName: "Bank A", accountName: "Shop", iban: "AE07 0331 2345 6789 0123 456" })).toEqual({ status: "saved" });
    expect((await db.seller.findUniqueOrThrow({ where: { id: s.id } })).iban).toBe("AE070331234567890123456");
    expect(await P.requestBankChange(s.id, { bankName: "Bank A", accountName: "Shop", iban: "bad" })).toHaveProperty("error");

    h.emails.length = 0;
    expect(await P.requestBankChange(s.id, { bankName: "Bank B", accountName: "Shop", iban: "AE460030000123456789012" })).toEqual({ status: "pending" });
    const pending = await db.seller.findUniqueOrThrow({ where: { id: s.id } });
    expect(pending.iban).toBe("AE070331234567890123456"); // old IBAN still in force
    expect(pending.pendingIban).toBe("AE460030000123456789012");
    const mail = h.emails.find((e) => e.subject.startsWith("Confirm"))!;
    const token = /token=([\w-]+)/.exec(mail.html)![1];
    expect(pending.pendingBankToken).toBe(P.hashToken(token)); // only the hash is stored
    expect(P.payoutEligibility(pending, { availableTx: 400, totalTx: 400, openPayouts: 0 }, cfg).eligible).toBe(false);

    await expect(P.approveBankChange(s.id)).rejects.toThrow(/confirmed/);
    expect(await P.confirmBankChange("wrong")).toBeNull();
    expect(await P.confirmBankChange(token)).not.toBeNull();
    expect(await P.confirmBankChange(token)).toBeNull(); // single use
    await expect(P.approveBankChange(s.id)).rejects.toThrow(/cooldown/);
    const done = await P.approveBankChange(s.id, new Date(Date.now() + 73 * 3600_000));
    expect(done).toMatchObject({ iban: "AE460030000123456789012", bankName: "Bank B", pendingBankAt: null, pendingIban: null });
    expect(done.bankVerifiedAt).not.toBeNull();

    // rejection leaves the old account in place
    await P.requestBankChange(s.id, { bankName: "Bank C", accountName: "Shop", iban: "AE070331234567890123456" });
    await P.rejectBankChange(s.id, "Name mismatch");
    expect(await db.seller.findUniqueOrThrow({ where: { id: s.id } })).toMatchObject({ iban: "AE460030000123456789012", pendingBankAt: null });
  });

  it("approving a bank change pulls the seller out of open batches (old IBAN snapshot)", async () => {
    const s = await seller({}, 600);
    const b = (await P.createPayoutBatch({ createdBy: "test" }))!;
    batchIds.push(b.id);
    expect(await db.payout.count({ where: { batchId: b.id, sellerId: s.id } })).toBe(1);
    h.emails.length = 0;
    await P.requestBankChange(s.id, { bankName: "New", accountName: "Shop", iban: "AE460030000123456789012" });
    const token = /token=([\w-]+)/.exec(h.emails.find((e) => e.subject.startsWith("Confirm"))!.html)![1];
    await P.confirmBankChange(token);
    await P.approveBankChange(s.id, new Date(Date.now() + 100 * 3600_000));
    expect(await db.payout.count({ where: { batchId: b.id, sellerId: s.id } })).toBe(0);
  });
});

describe("trade licence reminders", () => {
  it("classifies licences", () => {
    const now = new Date("2026-11-30T00:00:00Z");
    expect(K.licenceState(null, now)).toBe("MISSING");
    expect(K.licenceState(new Date("2026-11-01"), now)).toBe("EXPIRED");
    expect(K.licenceState(new Date("2026-12-15"), now, 30)).toBe("EXPIRING");
    expect(K.licenceState(new Date("2027-06-01"), now, 30)).toBe("OK");
  });

  it("reminds at most weekly and can pause expired sellers", async () => {
    const expiring = await seller({ tradeLicenseExpiry: new Date(Date.now() + 10 * 86400_000) });
    const expired = await seller({ tradeLicenseExpiry: new Date(Date.now() - 2 * 86400_000) });
    h.emails.length = 0;
    await K.remindLicences();
    expect(h.emails.some((e) => e.to === expiring.email && /expires in 10 days/.test(e.subject))).toBe(true);
    expect(h.emails.some((e) => e.to === expired.email && /expired/.test(e.subject))).toBe(true);
    h.emails.length = 0;
    await K.remindLicences();
    expect(h.emails.some((e) => e.to === expiring.email)).toBe(false); // already reminded this week

    const { updateSettings } = await import("@/lib/settings");
    await updateSettings({ marketplace: { suspendOnLicenceExpiry: true } });
    const r = await K.remindLicences();
    expect(r.suspended).toBeGreaterThanOrEqual(1);
    expect((await db.seller.findUniqueOrThrow({ where: { id: expired.id } })).status).toBe("SUSPENDED");
    expect((await db.seller.findUniqueOrThrow({ where: { id: expiring.id } })).status).toBe("APPROVED");
  });
});
