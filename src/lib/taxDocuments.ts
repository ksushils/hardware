import "server-only";
import type { Order, OrderItem, Prisma, SellerOrder, TaxDocument } from "@prisma/client";
import { db } from "./db";
import { getSettings, type StoreSettings } from "./settings";
import { allocate, roundHalfAwayFromZero, toMinor } from "./money";
import { orderEvent } from "./activity";

/*
 * UAE tax documents (immutable once issued; amounts in fils).
 *
 *  SALES_INVOICE       customer invoice. DISCLOSED_AGENT model: one per supplier (the platform for store-owned lines and fees,
 *                      each seller for their own lines + delivery fee, issued by the platform on the seller's behalf with the
 *                      seller's name and TRN — Exec. Reg. Art. 59(11)). PRINCIPAL model: one platform invoice for everything.
 *  CREDIT_NOTE         refund against a sales invoice; always references the original (Art. 60) and never exceeds what is left.
 *  COMMISSION_INVOICE  platform → seller, for marketplace commission (5%, or zero-rated for qualifying non-resident sellers).
 *  COMMISSION_CREDIT   reduces commission when a refund cuts a seller's sale after the commission was invoiced.
 *
 * For COMMISSION_* documents supplierType is PLATFORM and `supplierId` holds the SELLER the document is addressed to
 * (the counterparty), so documents can be listed and de-duplicated per seller without a schema change.
 *
 * Nothing here updates or deletes an issued document except `einvoiceStatus`.
 */

export type DocKind = "SALES_INVOICE" | "CREDIT_NOTE" | "COMMISSION_INVOICE" | "COMMISSION_CREDIT";
export type DocLine = {
  description: string;
  qty: number;
  unitGross: number; // VAT-inclusive unit price (fils)
  gross: number; // qty × unit (negative for discount lines)
  net: number;
  vat: number;
  vatRate: number; // percent; 0 for non-tax invoices / zero-rated
  sku?: string | null;
  sellerOrderId?: string | null; // commission lines
  orderNumber?: string | null; // commission lines
  orderItemId?: string | null;
};
export type Party = { name: string; tradingName?: string | null; address?: string | null; emirate?: string | null; trn?: string | null; vatRegistered?: boolean; email?: string | null; phone?: string | null; resident?: boolean };

const PAID = ["PAID", "PARTIALLY_REFUNDED", "REFUNDED"];
const pad = (n: number) => String(n).padStart(6, "0");
const slugCode = (slug: string) => slug.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 12) || "SELLER";

/** Gap-free sequential number for a series, allocated inside the caller's transaction (rolled back with it). */
export async function nextNumber(tx: Prisma.TransactionClient, series: string) {
  const row = await tx.documentSequence.upsert({ where: { series }, create: { series, next: 2 }, update: { next: { increment: 1 } } });
  return row.next - 1;
}

/** Serialises document issuing: a real write to a lock row first, so two concurrent requests can't both pass an "already issued?" check. */
async function lockIssuing(tx: Prisma.TransactionClient) {
  await tx.documentSequence.upsert({ where: { series: "__issue_lock__" }, create: { series: "__issue_lock__", next: 1 }, update: { next: { increment: 1 } } });
}

/** Formats the human document number for a series. */
function formatNumber(series: string, n: number, s: StoreSettings, sellerSlug?: string) {
  const t = s.tax;
  if (series.startsWith("S:")) {
    const kind = series.split(":")[2]; // INV | CN
    return `${slugCode(sellerSlug ?? "SELLER")}-${kind}-${pad(n)}`;
  }
  switch (series) {
    case "INV": return `${t.invoicePrefix}-${pad(n)}`;
    case "CN": return `${t.creditNotePrefix}-${pad(n)}`;
    case "COM": return `${t.commissionPrefix}-${pad(n)}`;
    case "COMCN": return `${t.commissionPrefix}-CN-${pad(n)}`;
    default: return `${series}-${pad(n)}`;
  }
}

function platformParty(s: StoreSettings): Party {
  return { name: s.legalName || s.storeName, tradingName: s.storeName, address: s.address, trn: s.trn || null, vatRegistered: !!s.trn, email: s.email, phone: s.phone, resident: true };
}
function sellerParty(se: { shopName: string; address: string; emirate: string; trn: string | null; vatRegistered: boolean; email: string; phone: string; resident: boolean }): Party {
  return { name: se.shopName, address: se.address, emirate: se.emirate, trn: se.vatRegistered ? se.trn : null, vatRegistered: se.vatRegistered, email: se.email, phone: se.phone, resident: se.resident };
}
function customerParty(o: Order): Party {
  return { name: o.fullName, address: [o.building, o.street, o.area].filter(Boolean).join(", "), emirate: o.emirate, email: o.email, phone: o.phone };
}

/** VAT for a VAT-inclusive gross at `rate` %, spread over lines by gross so every line and the totals add up exactly. */
function withVat(lines: Omit<DocLine, "net" | "vat" | "vatRate">[], rate: number): DocLine[] {
  const gross = lines.reduce((a, l) => a + l.gross, 0);
  if (!rate || gross <= 0) return lines.map((l) => ({ ...l, net: l.gross, vat: 0, vatRate: 0 }));
  const vatTotal = gross - roundHalfAwayFromZero(gross / (1 + rate / 100));
  // per-line VAT (signed, so discount lines carry negative VAT), residual put on the largest line
  const vats = lines.map((l) => l.gross - roundHalfAwayFromZero(l.gross / (1 + rate / 100)));
  const residual = vatTotal - vats.reduce((a, b) => a + b, 0);
  if (residual) {
    let big = 0;
    lines.forEach((l, i) => { if (l.gross > lines[big].gross) big = i; });
    vats[big] += residual;
  }
  return lines.map((l, i) => ({ ...l, vat: vats[i], net: l.gross - vats[i], vatRate: rate }));
}

const CONDITION_WORD: Record<string, string> = { OPEN_BOX: "Open box", REFURBISHED: "Refurbished", USED: "Used", PARTS: "For parts" };
function lineDescription(i: OrderItem) {
  let cond = "";
  try {
    const c = i.conditionSnapshot ? JSON.parse(i.conditionSnapshot) : null;
    if (c?.conditionType && CONDITION_WORD[c.conditionType]) cond = ` — ${CONDITION_WORD[c.conditionType]}${c.cosmeticGrade ? ` (${c.cosmeticGrade})` : ""}`;
  } catch { /* old orders have no snapshot */ }
  return `${i.name}${i.variantTitle ? ` · ${i.variantTitle}` : ""}${cond}`;
}

type Planned = { key: string; supplierType: "PLATFORM" | "SELLER"; supplierId: string | null; supplier: Party; isTaxInvoice: boolean; sellerOrderId: string | null; sellerSlug?: string; lines: Omit<DocLine, "net" | "vat" | "vatRate">[] };

/** Works out which sales invoices an order needs (one per supplier under the disclosed-agent model). */
async function planSalesDocuments(order: Order & { items: OrderItem[]; sellerOrders: SellerOrder[] }, s: StoreSettings) {
  const model = s.tax.model;
  const sellerIds = [...new Set(order.items.map((i) => i.sellerId).filter((x): x is string => !!x))];
  const sellers = new Map((await db.seller.findMany({ where: { id: { in: sellerIds } } })).map((x) => [x.id, x]));
  const plans = new Map<string, Planned>();
  const platform = (): Planned => {
    if (!plans.has("PLATFORM")) plans.set("PLATFORM", { key: "PLATFORM", supplierType: "PLATFORM", supplierId: null, supplier: platformParty(s), isTaxInvoice: true, sellerOrderId: null, lines: [] });
    return plans.get("PLATFORM")!;
  };
  const sellerPlan = (sellerId: string): Planned => {
    const key = `SELLER:${sellerId}`;
    if (!plans.has(key)) {
      const se = sellers.get(sellerId);
      const so = order.sellerOrders.find((x) => x.sellerId === sellerId);
      plans.set(key, {
        key, supplierType: "SELLER", supplierId: sellerId, sellerSlug: se?.slug,
        supplier: se ? sellerParty(se) : { name: order.items.find((i) => i.sellerId === sellerId)?.sellerName ?? "Seller" },
        isTaxInvoice: !!se?.vatRegistered && !!se?.trn, sellerOrderId: so?.id ?? null, lines: [],
      });
    }
    return plans.get(key)!;
  };

  for (const i of order.items) {
    const unit = toMinor(i.price);
    const target = model === "DISCLOSED_AGENT" && i.sellerId ? sellerPlan(i.sellerId) : platform();
    target.lines.push({ description: lineDescription(i), qty: i.quantity, unitGross: unit, gross: unit * i.quantity, sku: i.sku, orderItemId: i.id });
    if (i.warranty && i.warrantyPrice > 0) {
      const w = toMinor(i.warrantyPrice);
      // Care+ is always the platform's own product
      platform().lines.push({ description: `Care+ extended warranty — ${i.name}`, qty: i.quantity, unitGross: w, gross: w * i.quantity, orderItemId: i.id });
    }
  }
  let sellerShip = 0;
  for (const so of order.sellerOrders) {
    const fee = toMinor(so.shippingFee ?? 0);
    if (fee <= 0) continue;
    sellerShip += fee;
    const target = model === "DISCLOSED_AGENT" ? sellerPlan(so.sellerId) : platform();
    target.lines.push({ description: "Delivery", qty: 1, unitGross: fee, gross: fee });
  }
  const storeShip = Math.max(0, toMinor(order.shipping) - sellerShip);
  if (storeShip > 0) platform().lines.push({ description: `Delivery — ${order.shippingRateName}`, qty: 1, unitGross: storeShip, gross: storeShip });
  const cod = toMinor(order.codFee);
  if (cod > 0) platform().lines.push({ description: "Cash on delivery fee", qty: 1, unitGross: cod, gross: cod });

  // store-funded discount: allocated across documents by gross (largest remainder, exact)
  const list = [...plans.values()].filter((p) => p.lines.length);
  const disc = toMinor(order.discount);
  if (disc > 0 && list.length) {
    const parts = allocate(disc, list.map((p) => p.lines.reduce((a, l) => a + l.gross, 0)));
    list.forEach((p, idx) => {
      if (parts[idx]) p.lines.push({ description: `Discount${order.discountCode ? ` (${order.discountCode})` : ""}`, qty: 1, unitGross: -parts[idx], gross: -parts[idx] });
    });
  }
  return list;
}

/** Issues the sales invoice(s) for a paid order. Idempotent: only missing documents are created (safe to call repeatedly). */
export async function issueSalesInvoices(orderId: string): Promise<TaxDocument[]> {
  const order = await db.order.findUnique({ where: { id: orderId }, include: { items: true, sellerOrders: true } });
  if (!order || order.status === "DRAFT" || !PAID.includes(order.paymentStatus)) return [];
  const s = await getSettings();
  const plans = await planSalesDocuments(order, s);
  const created: TaxDocument[] = [];
  for (const p of plans) {
    const doc = await db.$transaction(async (tx) => {
      await lockIssuing(tx);
      const exists = await tx.taxDocument.findFirst({ where: { orderId, kind: "SALES_INVOICE", supplierType: p.supplierType, supplierId: p.supplierId } });
      if (exists) return null;
      const rate = p.isTaxInvoice ? s.tax.rate : 0;
      const lines = withVat(p.lines, rate);
      const series = p.supplierType === "SELLER" ? `S:${p.supplierId}:INV` : "INV";
      const n = await nextNumber(tx, series);
      return tx.taxDocument.create({
        data: {
          number: formatNumber(series, n, s, p.sellerSlug), kind: "SALES_INVOICE", vatModel: s.tax.model, isTaxInvoice: p.isTaxInvoice,
          supplierType: p.supplierType, supplierId: p.supplierId, supplier: JSON.stringify(p.supplier), recipient: JSON.stringify(customerParty(order)),
          orderId, sellerOrderId: p.sellerOrderId, currency: s.currency || "AED",
          net: lines.reduce((a, l) => a + l.net, 0), vat: lines.reduce((a, l) => a + l.vat, 0), total: lines.reduce((a, l) => a + l.gross, 0),
          lines: JSON.stringify(lines), emirate: order.emirate,
          issuedBy: p.supplierType === "SELLER" ? s.legalName || s.storeName : null,
        },
      });
    });
    if (doc) created.push(doc);
  }
  if (created.length) await orderEvent(orderId, "invoice", `Issued ${created.map((d) => d.number).join(", ")}.`);
  return created;
}

/** Credited so far against a document (positive fils). */
async function creditedAgainst(tx: Prisma.TransactionClient | typeof db, docId: string) {
  const agg = await tx.taxDocument.aggregate({ where: { originalId: docId }, _sum: { total: true } });
  return -(agg._sum.total ?? 0); // credit notes carry negative totals
}

/** Share of a seller's commission removed by a credit of `creditMinor` against that seller's invoice whose total was `invoiceTotal` (fils). */
export function commissionShareOfCredit(creditMinor: number, invoiceTotal: number, so: { commissionTotal: number }) {
  if (invoiceTotal <= 0) return 0;
  return Math.min(toMinor(so.commissionTotal), roundHalfAwayFromZero((creditMinor * toMinor(so.commissionTotal)) / invoiceTotal));
}

/**
 * Credit note(s) for a refund, allocated across the order's sales invoices: by the restocked items when given,
 * otherwise in proportion to what is left on each invoice. Never credits more than remains. Idempotent per refund.
 * `target.sellerId` limits the credit to that seller's invoice (support-case refunds for one seller's item).
 */
export async function issueCreditNote(refundId: string, target: { sellerId?: string; orderItemIds?: string[] } = {}): Promise<TaxDocument[]> {
  const refund = await db.refund.findUnique({ where: { id: refundId } });
  if (!refund || refund.amount <= 0) return [];
  if (await db.taxDocument.findFirst({ where: { refundId, kind: "CREDIT_NOTE" } })) return [];
  await issueSalesInvoices(refund.orderId); // make sure there is something to credit
  const s = await getSettings();
  let docs = await db.taxDocument.findMany({ where: { orderId: refund.orderId, kind: "SALES_INVOICE" }, orderBy: { issuedAt: "asc" } });
  if (target.sellerId) {
    const only = docs.filter((d) => d.supplierType === "SELLER" && d.supplierId === target.sellerId);
    if (only.length) docs = only; // principal model: the single platform invoice is credited
  }
  if (!docs.length) return [];
  const remaining = await Promise.all(docs.map(async (d) => Math.max(0, d.total - (await creditedAgainst(db, d.id)))));
  // weights: restocked/selected items when they map to invoice lines, otherwise remaining value
  const ids = target.orderItemIds ?? [];
  let weights = remaining;
  if (ids.length) {
    const w = docs.map((d) => (JSON.parse(d.lines) as DocLine[]).filter((l) => l.orderItemId && ids.includes(l.orderItemId)).reduce((a, l) => a + l.gross, 0));
    if (w.some((x) => x > 0)) weights = w.map((x, i) => Math.min(x, remaining[i]));
  }
  let amount = Math.min(toMinor(refund.amount), remaining.reduce((a, b) => a + b, 0));
  if (amount <= 0 || weights.every((x) => x <= 0)) return [];
  // allocate, capping at what is left on each invoice and spilling the excess to the others
  const alloc = docs.map(() => 0);
  let pool = amount;
  for (let round = 0; round < docs.length && pool > 0; round++) {
    const room = docs.map((_, i) => Math.max(0, remaining[i] - alloc[i]));
    const w = weights.map((x, i) => (room[i] > 0 ? Math.max(x, round ? room[i] : x) : 0));
    if (w.every((x) => x <= 0)) break;
    const parts = allocate(pool, w);
    parts.forEach((p, i) => { const take = Math.min(p, room[i]); alloc[i] += take; pool -= take; });
  }
  amount -= pool;

  const out: TaxDocument[] = [];
  for (let i = 0; i < docs.length; i++) {
    const credit = alloc[i];
    if (credit <= 0) continue;
    const orig = docs[i];
    const doc = await db.$transaction(async (tx) => {
      await lockIssuing(tx);
      const left = orig.total - (await creditedAgainst(tx, orig.id));
      const c = Math.min(credit, left);
      if (c <= 0) return null;
      const vat = orig.total > 0 ? roundHalfAwayFromZero((c * orig.vat) / orig.total) : 0;
      const rate = orig.isTaxInvoice ? (JSON.parse(orig.lines) as DocLine[]).find((l) => l.vatRate)?.vatRate ?? 0 : 0;
      const lines: DocLine[] = [{ description: `Refund against ${orig.number}${refund.reason ? ` — ${refund.reason}` : ""}`, qty: 1, unitGross: -c, gross: -c, net: -(c - vat), vat: -vat, vatRate: rate }];
      const series = orig.supplierType === "SELLER" ? `S:${orig.supplierId}:CN` : "CN";
      const sellerSlug = orig.supplierType === "SELLER" ? (await tx.seller.findUnique({ where: { id: orig.supplierId! }, select: { slug: true } }))?.slug : undefined;
      const n = await nextNumber(tx, series);
      return tx.taxDocument.create({
        data: {
          number: formatNumber(series, n, s, sellerSlug), kind: "CREDIT_NOTE", vatModel: orig.vatModel, isTaxInvoice: orig.isTaxInvoice,
          supplierType: orig.supplierType, supplierId: orig.supplierId, supplier: orig.supplier, recipient: orig.recipient,
          orderId: orig.orderId, sellerOrderId: orig.sellerOrderId, refundId, originalId: orig.id, currency: orig.currency,
          net: -(c - vat), vat: -vat, total: -c, lines: JSON.stringify(lines), emirate: orig.emirate, issuedBy: orig.issuedBy,
        },
      });
    });
    if (!doc) continue;
    out.push(doc);
    // commission already invoiced to this seller? Reduce it with a commission credit note.
    if (orig.supplierType === "SELLER" && orig.sellerOrderId) await creditCommissionForRefund(orig.sellerOrderId, doc.total * -1, orig.total, refundId, s);
  }
  if (out.length) await orderEvent(refund.orderId, "invoice", `Issued credit note${out.length > 1 ? "s" : ""} ${out.map((d) => d.number).join(", ")}.`);
  return out;
}

/** Finds the commission invoice that already covers a seller order (if any). */
async function commissionInvoiceFor(sellerOrderId: string, sellerId: string) {
  const docs = await db.taxDocument.findMany({ where: { kind: "COMMISSION_INVOICE", supplierId: sellerId } });
  return docs.find((d) => (JSON.parse(d.lines) as DocLine[]).some((l) => l.sellerOrderId === sellerOrderId)) ?? null;
}

async function creditCommissionForRefund(sellerOrderId: string, creditMinor: number, invoiceTotal: number, refundId: string, s: StoreSettings) {
  const so = await db.sellerOrder.findUnique({ where: { id: sellerOrderId }, include: { order: true } });
  if (!so) return;
  const inv = await commissionInvoiceFor(so.id, so.sellerId);
  if (!inv) return; // not yet invoiced: the next commission invoice is net of this refund
  const share = commissionShareOfCredit(creditMinor, invoiceTotal, so);
  if (share <= 0) return;
  await db.$transaction(async (tx) => {
    await lockIssuing(tx);
    if (await tx.taxDocument.findFirst({ where: { refundId, kind: "COMMISSION_CREDIT", sellerOrderId: so.id } })) return;
    const left = inv.total - (await creditedAgainst(tx, inv.id));
    const c = Math.min(share, left);
    if (c <= 0) return;
    const rate = inv.zeroRated ? 0 : s.tax.rate;
    const vat = rate ? c - roundHalfAwayFromZero(c / (1 + rate / 100)) : 0;
    const lines: DocLine[] = [{ description: `Commission reversed — refund on order ${so.order.number}`, qty: 1, unitGross: -c, gross: -c, net: -(c - vat), vat: -vat, vatRate: rate, sellerOrderId: so.id, orderNumber: so.order.number }];
    const n = await nextNumber(tx, "COMCN");
    await tx.taxDocument.create({
      data: {
        number: formatNumber("COMCN", n, s), kind: "COMMISSION_CREDIT", vatModel: s.tax.model, isTaxInvoice: inv.isTaxInvoice, zeroRated: inv.zeroRated,
        supplierType: "PLATFORM", supplierId: so.sellerId, supplier: inv.supplier, recipient: inv.recipient, sellerOrderId: so.id, refundId, originalId: inv.id,
        currency: inv.currency, net: -(c - vat), vat: -vat, total: -c, lines: JSON.stringify(lines), emirate: inv.emirate,
      },
    });
  });
}

/**
 * Commission invoices to sellers for delivered seller orders.
 *  MONTHLY: one invoice per seller for seller orders delivered in [periodStart, periodEnd) not yet invoiced.
 *  PER_ORDER: pass `sellerOrderId` to invoice a single delivered seller order.
 * Commission in our data is VAT-inclusive; resident sellers are charged 5% VAT inside it, non-resident sellers are zero-rated.
 * Refunds credited before invoicing reduce the line (net of refunds). Idempotent per seller+period / seller order.
 */
export async function issueCommissionInvoices(opts: { periodStart?: Date; periodEnd?: Date; sellerId?: string; sellerOrderId?: string }) {
  const s = await getSettings();
  const where: Prisma.SellerOrderWhereInput = { status: "DELIVERED", commissionTotal: { gt: 0 } };
  if (opts.sellerOrderId) where.id = opts.sellerOrderId;
  else where.deliveredAt = { gte: opts.periodStart, lt: opts.periodEnd };
  if (opts.sellerId) where.sellerId = opts.sellerId;
  const sos = await db.sellerOrder.findMany({ where, include: { order: true, seller: true }, orderBy: { deliveredAt: "asc" } });
  const bySeller = new Map<string, typeof sos>();
  for (const so of sos) bySeller.set(so.sellerId, [...(bySeller.get(so.sellerId) ?? []), so]);
  const created: TaxDocument[] = [];
  for (const [sellerId, list] of bySeller) {
    const seller = list[0].seller;
    const doc = await db.$transaction(async (tx) => {
      await lockIssuing(tx);
      if (!opts.sellerOrderId && (await tx.taxDocument.findFirst({ where: { kind: "COMMISSION_INVOICE", supplierId: sellerId, periodStart: opts.periodStart, periodEnd: opts.periodEnd } }))) return null;
      const already = (await tx.taxDocument.findMany({ where: { kind: "COMMISSION_INVOICE", supplierId: sellerId } })).flatMap((d) => (JSON.parse(d.lines) as DocLine[]).map((l) => l.sellerOrderId));
      const raw: Omit<DocLine, "net" | "vat" | "vatRate">[] = [];
      for (const so of list) {
        if (already.includes(so.id)) continue;
        // refunds credited on the seller's invoice before now reduce the commission (net-of-refunds line)
        const credits = await tx.taxDocument.findMany({ where: { kind: "CREDIT_NOTE", supplierType: "SELLER", sellerOrderId: so.id } });
        const origs = new Map((await tx.taxDocument.findMany({ where: { id: { in: credits.map((c) => c.originalId!).filter(Boolean) } } })).map((d) => [d.id, d.total]));
        const reduced = Math.min(toMinor(so.commissionTotal), credits.reduce((a, c) => a + commissionShareOfCredit(-c.total, origs.get(c.originalId!) ?? 0, so), 0));
        const amount = Math.max(0, toMinor(so.commissionTotal) - reduced);
        if (amount <= 0) continue;
        raw.push({ description: `Marketplace commission — order ${so.order.number}${reduced ? " (net of refunds)" : ""}`, qty: 1, unitGross: amount, gross: amount, sellerOrderId: so.id, orderNumber: so.order.number });
      }
      if (!raw.length) return null;
      const zeroRated = !seller.resident;
      const lines = withVat(raw, zeroRated ? 0 : s.tax.rate);
      const n = await nextNumber(tx, "COM");
      return tx.taxDocument.create({
        data: {
          number: formatNumber("COM", n, s), kind: "COMMISSION_INVOICE", vatModel: s.tax.model, isTaxInvoice: !!s.trn, zeroRated,
          supplierType: "PLATFORM", supplierId: sellerId, supplier: JSON.stringify(platformParty(s)), recipient: JSON.stringify(sellerParty(seller)),
          sellerOrderId: opts.sellerOrderId ?? null, periodStart: opts.periodStart ?? null, periodEnd: opts.periodEnd ?? null, currency: s.currency || "AED",
          net: lines.reduce((a, l) => a + l.net, 0), vat: lines.reduce((a, l) => a + l.vat, 0), total: lines.reduce((a, l) => a + l.gross, 0),
          lines: JSON.stringify(lines), emirate: seller.emirate,
        },
      });
    });
    if (doc) created.push(doc);
  }
  return created;
}

/** Last calendar month in UAE time as [start, end). */
export function previousMonth(now = new Date()) {
  const uae = new Date(now.getTime() + 4 * 3600_000);
  const end = new Date(Date.UTC(uae.getUTCFullYear(), uae.getUTCMonth(), 1) - 4 * 3600_000);
  const start = new Date(Date.UTC(uae.getUTCFullYear(), uae.getUTCMonth() - 1, 1) - 4 * 3600_000);
  return { start, end };
}

/** Per-order commission invoicing hook (settings.tax.commissionInvoicing = PER_ORDER), called when a seller order is delivered. */
export async function onSellerOrderDelivered(sellerOrderId: string) {
  const s = await getSettings();
  if (s.tax.commissionInvoicing !== "PER_ORDER") return [];
  return issueCommissionInvoices({ sellerOrderId });
}

// ── Safe wrappers: tax documents must never block the order flow ──
async function safe<T>(label: string, orderId: string | null, fn: () => Promise<T>) {
  try {
    return await fn();
  } catch (e) {
    console.error(`[tax documents] ${label}:`, e);
    if (orderId) await orderEvent(orderId, "invoice_error", `Could not issue ${label}: ${e instanceof Error ? e.message : e}. Use "Issue missing documents" on the order.`).catch(() => {});
    return null;
  }
}
export const issueSalesInvoicesSafe = (orderId: string) => safe("sales invoice", orderId, () => issueSalesInvoices(orderId));
export const issueCreditNoteSafe = (refundId: string, orderId: string, target?: { sellerId?: string; orderItemIds?: string[] }) => safe("credit note", orderId, () => issueCreditNote(refundId, target));
export const onSellerOrderDeliveredSafe = (sellerOrderId: string, orderId: string) => safe("commission invoice", orderId, () => onSellerOrderDelivered(sellerOrderId));

/** The only mutation allowed on an issued document. */
export async function markEinvoiceStatus(id: string, status: "EXPORTED" | "SENT") {
  return db.taxDocument.update({ where: { id }, data: { einvoiceStatus: status } });
}

export const DOC_TITLE: Record<string, [string, string]> = {
  SALES_INVOICE: ["Tax Invoice", "فاتورة ضريبية"],
  CREDIT_NOTE: ["Tax Credit Note", "إشعار دائن ضريبي"],
  COMMISSION_INVOICE: ["Tax Invoice — Commission", "فاتورة ضريبية — عمولة"],
  COMMISSION_CREDIT: ["Tax Credit Note — Commission", "إشعار دائن ضريبي — عمولة"],
};
/** Title shown on the document (a non-registered supplier issues a plain invoice, not a tax invoice). */
export function docTitle(d: Pick<TaxDocument, "kind" | "isTaxInvoice">): [string, string] {
  if (d.isTaxInvoice) return DOC_TITLE[d.kind] ?? ["Document", "مستند"];
  return d.kind === "CREDIT_NOTE" || d.kind === "COMMISSION_CREDIT" ? ["Credit Note", "إشعار دائن"] : ["Invoice", "فاتورة"];
}
export const parseParty = (j: string): Party => { try { return JSON.parse(j); } catch { return { name: "" }; } };
export const parseLines = (j: string): DocLine[] => { try { return JSON.parse(j); } catch { return []; } };
