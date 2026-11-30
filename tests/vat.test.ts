import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/auth", () => ({ getUser: async () => null }));
vi.mock("@/lib/mailer", () => ({ sendEmail: async () => {}, btn: () => "" }));

// UAE VAT documents: per-supplier invoices (disclosed agent), principal model, credit notes, commission invoices, numbering, ledger.
const ok = (c: boolean, m: string) => expect(c, m).toBe(true);

describe("VAT tax documents", () => {
  it("issues compliant, idempotent, gap-free documents", async () => {
    const { db } = await import("@/lib/db");
    const { replaceSetting, getSettings } = await import("@/lib/settings");
    const T = await import("@/lib/taxDocuments");
    const P = await import("@/lib/ledgerPosting");
    const { makeSeller } = await import("./helpers/factories");
    const base = await getSettings();
    await replaceSetting("trn", "100000000000003");
    await replaceSetting("tax", { ...base.tax, model: "DISCLOSED_AGENT", commissionInvoicing: "MONTHLY" });

    const regd = await db.seller.update({ where: { id: (await makeSeller()).id }, data: { vatRegistered: true, trn: "100111222300003", resident: true } });
    const plain = await db.seller.update({ where: { id: (await makeSeller()).id }, data: { vatRegistered: false, trn: null, resident: false } });

    async function makeOrder(number: string) {
      // store RAM 299 + Care+ 29, registered seller GPU 1000 (+15 delivery), non-registered seller SSD 500; discount 60, gift card 100
      const order = await db.order.create({ data: {
        number, email: "c@example.com", paymentMethod: "CARD", paymentStatus: "PAID", status: "OPEN", subtotal: 1828, discount: 60, discountCode: "SAVE60",
        shipping: 40, codFee: 0, giftCardCode: "G1", giftCardAmount: 100, vat: 0, total: 1708, shippingRateName: "Standard",
        fullName: "Customer", phone: "0501234567", emirate: "Sharjah", area: "Al Nahda", street: "St 1", building: "B1",
        items: { create: [
          { name: "Store RAM", image: "", price: 299, quantity: 1, warranty: true, warrantyPrice: 29 },
          { name: "Seller GPU", image: "", price: 1000, quantity: 1, sellerId: regd.id, commissionAmount: 105, sellerEarning: 895 },
          { name: "Seller SSD", image: "", price: 500, quantity: 1, sellerId: plain.id, commissionAmount: 50, sellerEarning: 450 },
        ] },
      }, include: { items: true } });
      const soA = await db.sellerOrder.create({ data: { orderId: order.id, sellerId: regd.id, subtotal: 1000, commissionTotal: 105, sellerEarning: 895, shippingFee: 15 } });
      const soB = await db.sellerOrder.create({ data: { orderId: order.id, sellerId: plain.id, subtotal: 500, commissionTotal: 50, sellerEarning: 450, shippingFee: 0 } });
      return { order, soA, soB };
    }

    // ── disclosed agent: one document per supplier
    const { order, soA, soB } = await makeOrder("TR-VAT-1");
    const docs = await T.issueSalesInvoices(order.id);
    ok(docs.length === 3, `three invoices (platform + 2 sellers), got ${docs.length}`);
    const platform = docs.find((d) => d.supplierType === "PLATFORM")!;
    const docA = docs.find((d) => d.supplierId === regd.id)!;
    const docB = docs.find((d) => d.supplierId === plain.id)!;
    ok(platform.isTaxInvoice && platform.vat > 0, "platform invoice is a tax invoice with VAT");
    ok(docA.isTaxInvoice && docA.vat > 0 && T.parseParty(docA.supplier).trn === "100111222300003", "registered seller: tax invoice carrying the seller's TRN");
    ok(!!docA.issuedBy, "seller invoice records that the platform issued it as agent");
    ok(!docB.isTaxInvoice && docB.vat === 0 && !T.parseParty(docB.supplier).trn, "non-registered seller: plain invoice, no VAT, no TRN");
    ok(docs.reduce((a, d) => a + d.total, 0) === 170800 + 10000, "document totals = amount charged + gift card (gift card is payment, not discount)");
    for (const d of docs) {
      const lines = T.parseLines(d.lines);
      ok(d.net + d.vat === d.total && lines.reduce((a, l) => a + l.gross, 0) === d.total && lines.reduce((a, l) => a + l.vat, 0) === d.vat, `${d.number}: lines and totals add up`);
    }
    ok(docs.every((d) => T.parseLines(d.lines).some((l) => l.description.startsWith("Discount"))), "discount allocated across all three documents");
    ok(T.parseLines(platform.lines).some((l) => l.description.startsWith("Care+")), "Care+ stays on the platform invoice");
    ok(T.parseLines(docA.lines).some((l) => l.description === "Delivery" && l.gross === 1500), "seller's own delivery fee is on the seller's invoice");
    ok(docA.vat === docA.total - Math.round(docA.total / 1.05), "VAT = 5/105 of the VAT-inclusive total");
    ok(platform.number === `${base.tax.invoicePrefix}-000001` && docA.number.endsWith("-INV-000001"), `numbering per series (${platform.number}, ${docA.number})`);

    // ── idempotency
    ok((await T.issueSalesInvoices(order.id)).length === 0 && (await db.taxDocument.count({ where: { orderId: order.id } })) === 3, "re-issuing creates nothing new");

    // ── gap-free numbering: a rolled-back transaction does not burn a number
    await db.$transaction(async (tx) => { await T.nextNumber(tx, "TEST"); await T.nextNumber(tx, "TEST"); });
    try { await db.$transaction(async (tx) => { await T.nextNumber(tx, "TEST"); throw new Error("rollback"); }); } catch { /* expected */ }
    ok((await db.$transaction((tx) => T.nextNumber(tx, "TEST"))) === 3, "sequence continues 1, 2, 3 after a rollback (no gaps)");

    // ── credit notes: reference the original, capped at what is left
    const r1 = await db.refund.create({ data: { orderId: order.id, amount: 300, reason: "damaged" } });
    const cn1 = await T.issueCreditNote(r1.id, { sellerId: regd.id });
    ok(cn1.length === 1 && cn1[0].originalId === docA.id && cn1[0].total === -30000 && cn1[0].kind === "CREDIT_NOTE", "seller-targeted credit note references the seller's invoice");
    ok(cn1[0].vat === -Math.round((30000 * docA.vat) / docA.total), "credit note VAT in the original's proportion");
    ok(T.parseLines(cn1[0].lines)[0].description.includes(docA.number), "credit note text names the original invoice number");
    ok((await T.issueCreditNote(r1.id, { sellerId: regd.id })).length === 0, "credit note per refund is idempotent");
    const r2 = await db.refund.create({ data: { orderId: order.id, amount: 5000 } });
    const cn2 = await T.issueCreditNote(r2.id, { sellerId: regd.id });
    ok(cn2.reduce((a, d) => a + d.total, 0) === -(docA.total - 30000), "a later refund is capped at what is left on the invoice");
    const r3 = await db.refund.create({ data: { orderId: order.id, amount: 100 } });
    const cn3 = await T.issueCreditNote(r3.id, { sellerId: regd.id });
    ok(cn3.length === 0, "nothing more is credited once the invoice is fully credited");

    // ── commission invoices: resident 5% vs non-resident zero-rated
    const deliveredAt = new Date(Date.UTC(2026, 9, 15));
    await db.sellerOrder.updateMany({ where: { id: { in: [soA.id, soB.id] } }, data: { status: "DELIVERED", deliveredAt } });
    const period = { periodStart: new Date(Date.UTC(2026, 9, 1)), periodEnd: new Date(Date.UTC(2026, 10, 1)) };
    const coms = await T.issueCommissionInvoices(period);
    const comA = coms.find((d) => d.supplierId === regd.id);
    const comB = coms.find((d) => d.supplierId === plain.id)!;
    ok(!comA, "seller A's sale was fully refunded before invoicing, so no commission invoice for it");
    ok(comB && comB.zeroRated && comB.vat === 0 && comB.total === 5000, "non-resident seller: commission zero-rated, no VAT");
    ok((await T.issueCommissionInvoices(period)).length === 0, "commission invoicing is idempotent per seller and period");

    const { order: o2, soA: a2 } = await makeOrder("TR-VAT-2");
    await T.issueSalesInvoices(o2.id);
    await db.sellerOrder.update({ where: { id: a2.id }, data: { status: "DELIVERED", deliveredAt } });
    const [comA2] = await T.issueCommissionInvoices({ ...period, sellerId: regd.id });
    ok(!!comA2 && !comA2.zeroRated && comA2.total === 10500 && comA2.vat === 10500 - Math.round(10500 / 1.05), "resident seller: 5% VAT inside the commission");
    // refund after invoicing → commission credit note
    const r4 = await db.refund.create({ data: { orderId: o2.id, amount: 203 } });
    await T.issueCreditNote(r4.id, { sellerId: regd.id });
    const cc = await db.taxDocument.findFirst({ where: { kind: "COMMISSION_CREDIT", refundId: r4.id } });
    ok(!!cc && cc.originalId === comA2.id && cc.total === -T.commissionShareOfCredit(20300, (await db.taxDocument.findFirst({ where: { orderId: o2.id, kind: "SALES_INVOICE", supplierId: regd.id } }))!.total, a2), "refund after invoicing issues a commission credit note against the commission invoice");

    // ── ledger: non-resident commission carries no VAT and the journal still balances
    const tx = await P.postOrderPaid(order.id);
    ok(tx!.lines.reduce((a, l) => a + l.amount, 0) === 0, "ORDER_PAID balances with a non-resident seller");
    const zr = tx!.lines.find((l) => l.account === "PLATFORM_COMMISSION" && l.memo?.startsWith("Zero-rated"));
    ok(!!zr && zr.amount === -5000, "non-resident commission booked in full as zero-rated (no VAT split)");
    const resComm = tx!.lines.filter((l) => l.account === "PLATFORM_COMMISSION" && !l.memo?.startsWith("Zero-rated")).reduce((a, l) => a + l.amount, 0);
    ok(resComm === -Math.round(10500 / 1.05), "resident commission booked ex-VAT");

    // ── principal model: one platform invoice for everything
    await replaceSetting("tax", { ...base.tax, model: "PRINCIPAL" });
    const { order: o3 } = await makeOrder("TR-VAT-3");
    const pd = (await Promise.all([T.issueSalesInvoices(o3.id), T.issueSalesInvoices(o3.id)])).flat();
    ok(pd.length === 1 && pd[0].supplierType === "PLATFORM" && pd[0].total === 180800 && pd[0].vatModel === "PRINCIPAL", "principal model issues a single platform invoice (even when two requests race)");
    await replaceSetting("tax", base.tax);
    await replaceSetting("trn", base.trn);
  });
});
