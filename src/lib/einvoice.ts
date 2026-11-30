import "server-only";
import type { TaxDocument } from "@prisma/client";
import { db } from "./db";
import { minorToDecimal } from "./money";
import { markEinvoiceStatus, parseLines, parseParty, type Party } from "./taxDocuments";

/*
 * UBL 2.1 XML in the shape of the UAE PINT-AE profile (Peppol), for B2B documents — today the platform's commission
 * invoices / credit notes to sellers. UAE e-invoicing runs through an Accredited Service Provider (ASP): this export is
 * a starting point for your ASP's onboarding. VALIDATE WITH YOUR ASP before relying on it — identifiers, code lists and
 * mandatory fields are set by the FTA/ASP specifications and may change.
 */
export const EINVOICE_KINDS = ["COMMISSION_INVOICE", "COMMISSION_CREDIT"];
const x = (s: string | number | null | undefined) => String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&apos;");
const amt = (fils: number, cur: string) => minorToDecimal(Math.abs(fils), cur);
const day = (d: Date) => new Date(d.getTime() + 4 * 3600_000).toISOString().slice(0, 10); // UAE date

function party(tag: "AccountingSupplierParty" | "AccountingCustomerParty", p: Party) {
  return `  <cac:${tag}>
    <cac:Party>
      ${p.trn ? `<cbc:EndpointID schemeID="0235">${x(p.trn)}</cbc:EndpointID>` : ""}
      <cac:PartyName><cbc:Name>${x(p.tradingName || p.name)}</cbc:Name></cac:PartyName>
      <cac:PostalAddress>
        <cbc:StreetName>${x(p.address)}</cbc:StreetName>
        <cbc:CountrySubentity>${x(p.emirate)}</cbc:CountrySubentity>
        <cac:Country><cbc:IdentificationCode>AE</cbc:IdentificationCode></cac:Country>
      </cac:PostalAddress>
      ${p.trn ? `<cac:PartyTaxScheme><cbc:CompanyID>${x(p.trn)}</cbc:CompanyID><cac:TaxScheme><cbc:ID>VAT</cbc:ID></cac:TaxScheme></cac:PartyTaxScheme>` : ""}
      <cac:PartyLegalEntity><cbc:RegistrationName>${x(p.name)}</cbc:RegistrationName></cac:PartyLegalEntity>
      ${p.email || p.phone ? `<cac:Contact>${p.phone ? `<cbc:Telephone>${x(p.phone)}</cbc:Telephone>` : ""}${p.email ? `<cbc:ElectronicMail>${x(p.email)}</cbc:ElectronicMail>` : ""}</cac:Contact>` : ""}
    </cac:Party>
  </cac:${tag}>`;
}

/** UBL 2.1 Invoice / CreditNote XML for one B2B document. */
export async function einvoiceXml(doc: TaxDocument) {
  if (!EINVOICE_KINDS.includes(doc.kind)) throw new Error("E-invoice export is available for commission documents (B2B) only");
  const credit = doc.kind === "COMMISSION_CREDIT";
  const root = credit ? "CreditNote" : "Invoice";
  const cur = doc.currency;
  const lines = parseLines(doc.lines);
  const cat = doc.zeroRated ? "Z" : "S";
  const pct = doc.zeroRated ? 0 : lines.find((l) => l.vatRate)?.vatRate ?? 5;
  const original = doc.originalId ? await db.taxDocument.findUnique({ where: { id: doc.originalId }, select: { number: true, issuedAt: true } }) : null;
  const lineTag = credit ? "CreditNoteLine" : "InvoiceLine";
  const qtyTag = credit ? "CreditedQuantity" : "InvoicedQuantity";
  return `<?xml version="1.0" encoding="UTF-8"?>
<!-- PINT-AE-style UBL 2.1 export. Validate with your Accredited Service Provider (ASP) before submission. -->
<${root} xmlns="urn:oasis:names:specification:ubl:schema:xsd:${root}-2" xmlns:cac="urn:oasis:names:specification:ubl:schema:xsd:CommonAggregateComponents-2" xmlns:cbc="urn:oasis:names:specification:ubl:schema:xsd:CommonBasicComponents-2">
  <cbc:CustomizationID>urn:peppol:pint:billing-1@ae-1</cbc:CustomizationID>
  <cbc:ProfileID>urn:peppol:bis:billing</cbc:ProfileID>
  <cbc:ID>${x(doc.number)}</cbc:ID>
  <cbc:IssueDate>${day(doc.issuedAt)}</cbc:IssueDate>
  <cbc:${credit ? "CreditNoteTypeCode" : "InvoiceTypeCode"}>${credit ? "381" : "380"}</cbc:${credit ? "CreditNoteTypeCode" : "InvoiceTypeCode"}>
  ${doc.zeroRated ? "<cbc:Note>Zero-rated: services supplied to a non-resident recipient</cbc:Note>" : ""}
  <cbc:DocumentCurrencyCode>${x(cur)}</cbc:DocumentCurrencyCode>
  ${doc.periodStart && doc.periodEnd ? `<cac:InvoicePeriod><cbc:StartDate>${day(doc.periodStart)}</cbc:StartDate><cbc:EndDate>${day(new Date(doc.periodEnd.getTime() - 1))}</cbc:EndDate></cac:InvoicePeriod>` : ""}
  ${original ? `<cac:BillingReference><cac:InvoiceDocumentReference><cbc:ID>${x(original.number)}</cbc:ID><cbc:IssueDate>${day(original.issuedAt)}</cbc:IssueDate></cac:InvoiceDocumentReference></cac:BillingReference>` : ""}
${party("AccountingSupplierParty", parseParty(doc.supplier))}
${party("AccountingCustomerParty", parseParty(doc.recipient))}
  <cac:TaxTotal>
    <cbc:TaxAmount currencyID="${x(cur)}">${amt(doc.vat, cur)}</cbc:TaxAmount>
    <cac:TaxSubtotal>
      <cbc:TaxableAmount currencyID="${x(cur)}">${amt(doc.net, cur)}</cbc:TaxableAmount>
      <cbc:TaxAmount currencyID="${x(cur)}">${amt(doc.vat, cur)}</cbc:TaxAmount>
      <cac:TaxCategory><cbc:ID>${cat}</cbc:ID><cbc:Percent>${pct}</cbc:Percent>${doc.zeroRated ? "<cbc:TaxExemptionReason>Export of services to a non-resident</cbc:TaxExemptionReason>" : ""}<cac:TaxScheme><cbc:ID>VAT</cbc:ID></cac:TaxScheme></cac:TaxCategory>
    </cac:TaxSubtotal>
  </cac:TaxTotal>
  <cac:LegalMonetaryTotal>
    <cbc:LineExtensionAmount currencyID="${x(cur)}">${amt(doc.net, cur)}</cbc:LineExtensionAmount>
    <cbc:TaxExclusiveAmount currencyID="${x(cur)}">${amt(doc.net, cur)}</cbc:TaxExclusiveAmount>
    <cbc:TaxInclusiveAmount currencyID="${x(cur)}">${amt(doc.total, cur)}</cbc:TaxInclusiveAmount>
    <cbc:PayableAmount currencyID="${x(cur)}">${amt(doc.total, cur)}</cbc:PayableAmount>
  </cac:LegalMonetaryTotal>
${lines.map((l, i) => `  <cac:${lineTag}>
    <cbc:ID>${i + 1}</cbc:ID>
    <cbc:${qtyTag} unitCode="C62">${Math.abs(l.qty)}</cbc:${qtyTag}>
    <cbc:LineExtensionAmount currencyID="${x(cur)}">${amt(l.net, cur)}</cbc:LineExtensionAmount>
    <cac:Item>
      <cbc:Name>${x(l.description)}</cbc:Name>
      <cac:ClassifiedTaxCategory><cbc:ID>${cat}</cbc:ID><cbc:Percent>${pct}</cbc:Percent><cac:TaxScheme><cbc:ID>VAT</cbc:ID></cac:TaxScheme></cac:ClassifiedTaxCategory>
    </cac:Item>
    <cac:Price><cbc:PriceAmount currencyID="${x(cur)}">${amt(Math.round(l.net / (l.qty || 1)), cur)}</cbc:PriceAmount></cac:Price>
  </cac:${lineTag}>`).join("\n")}
</${root}>
`;
}

/** Builds the XML and records that the document was exported (the only change ever made to an issued document). */
export async function exportEinvoice(doc: TaxDocument) {
  const xml = await einvoiceXml(doc);
  if (doc.einvoiceStatus === "NOT_SENT") await markEinvoiceStatus(doc.id, "EXPORTED");
  return xml;
}
