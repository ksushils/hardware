import "server-only";
import type { Prisma, TaxDocument } from "@prisma/client";
import { db } from "./db";
import { fromMinor } from "./money";
import { parseParty } from "./taxDocuments";

export type DocFilters = { kind?: string; from?: string; to?: string; q?: string; seller?: string; einvoice?: string };
const validDate = (s?: string) => !!s && !isNaN(+new Date(s));

/** Prisma filter for the documents list / CSV (dates are inclusive calendar days). */
export function documentWhere(f: DocFilters): Prisma.TaxDocumentWhereInput {
  const w: Prisma.TaxDocumentWhereInput = {};
  if (f.kind) w.kind = f.kind;
  if (f.seller) w.supplierId = f.seller;
  if (f.einvoice) w.einvoiceStatus = f.einvoice;
  const issued: Prisma.DateTimeFilter = {};
  if (validDate(f.from)) issued.gte = new Date(f.from!);
  if (validDate(f.to)) issued.lt = new Date(+new Date(f.to!) + 86400_000);
  if (Object.keys(issued).length) w.issuedAt = issued;
  if (f.q) w.OR = [{ number: { contains: f.q } }, { supplier: { contains: f.q } }, { recipient: { contains: f.q } }];
  return w;
}

export const DOC_CSV_HEADER = ["Number", "Kind", "Issued (UTC)", "Tax invoice", "VAT model", "Supplier", "Supplier TRN", "Recipient", "Recipient TRN", "Emirate", "Order", "Original", "Zero-rated", "Net", "VAT", "Total", "Currency", "E-invoice"];

/** CSV rows for documents (callers pass them to csvResponse, which neutralises formula cells). */
export async function documentCsvRows(docs: TaxDocument[]) {
  const orders = new Map((await db.order.findMany({ where: { id: { in: docs.map((d) => d.orderId).filter((x): x is string => !!x) } }, select: { id: true, number: true } })).map((o) => [o.id, o.number]));
  const originals = new Map((await db.taxDocument.findMany({ where: { id: { in: docs.map((d) => d.originalId).filter((x): x is string => !!x) } }, select: { id: true, number: true } })).map((o) => [o.id, o.number]));
  return docs.map((d) => {
    const sup = parseParty(d.supplier), rec = parseParty(d.recipient);
    return [d.number, d.kind, d.issuedAt.toISOString(), d.isTaxInvoice ? "yes" : "no", d.vatModel, sup.name, sup.trn ?? "", rec.name, rec.trn ?? "", d.emirate ?? "", d.orderId ? orders.get(d.orderId) ?? "" : "", d.originalId ? originals.get(d.originalId) ?? "" : "", d.zeroRated ? "yes" : "no", fromMinor(d.net), fromMinor(d.vat), fromMinor(d.total), d.currency, d.einvoiceStatus];
  });
}

export const EMIRATE_ORDER = ["Abu Dhabi", "Dubai", "Sharjah", "Ajman", "Umm Al Quwain", "Ras Al Khaimah", "Fujairah"];
type Amt = { net: number; vat: number };
const add = (a: Amt, d: { net: number; vat: number }) => { a.net += d.net; a.vat += d.vat; };
const z = (): Amt => ({ net: 0, vat: 0 });

/**
 * VAT summary for [from, to) built from issued documents (fils). Supports — does not replace — the FTA VAT return (VAT201).
 *  - platform standard-rated supplies by emirate (platform sales invoices + their credit notes + resident commission)
 *  - commission: resident (5%) vs zero-rated (non-resident sellers)
 *  - sales made as disclosed agent on sellers' behalf (for information: not the platform's output VAT)
 *  - credit-note adjustments included above, shown separately
 */
export async function vatReport(from: Date, to: Date) {
  const docs = await db.taxDocument.findMany({ where: { issuedAt: { gte: from, lt: to } } });
  const byEmirate = new Map<string, Amt>();
  const em = (e: string | null) => { const k = e && EMIRATE_ORDER.includes(e) ? e : e || "Unknown"; if (!byEmirate.has(k)) byEmirate.set(k, z()); return byEmirate.get(k)!; };
  const platformSales = z(), commissionResident = z(), commissionZero = z(), credits = z(), agentRegistered = z(), agentUnregistered = z();
  let agentCount = 0;
  for (const d of docs) {
    const isCredit = d.kind === "CREDIT_NOTE" || d.kind === "COMMISSION_CREDIT";
    if (d.supplierType === "SELLER") { add(d.isTaxInvoice ? agentRegistered : agentUnregistered, d); if (d.kind === "SALES_INVOICE") agentCount++; continue; }
    if (d.kind === "SALES_INVOICE" || d.kind === "CREDIT_NOTE") { add(platformSales, d); add(em(d.emirate), d); }
    else if (d.zeroRated) add(commissionZero, d);
    else { add(commissionResident, d); add(em(d.emirate), d); }
    if (isCredit) add(credits, d);
  }
  const emirates = [...byEmirate.entries()].sort((a, b) => (EMIRATE_ORDER.indexOf(a[0]) + 99) % 99 - (EMIRATE_ORDER.indexOf(b[0]) + 99) % 99);
  const standard = z(); for (const [, a] of emirates) add(standard, a);
  return { from, to, docCount: docs.length, emirates, standard, platformSales, commissionResident, commissionZero, credits, agentRegistered, agentUnregistered, agentCount };
}
