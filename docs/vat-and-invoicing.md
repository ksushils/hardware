# VAT & invoicing (UAE)

> **Not legal or tax advice.** This describes what the software does. Whether the disclosed-agent or principal model applies to your marketplace, how commission to non-resident sellers is treated, and what your return must contain are questions for your tax adviser. Confirm with them before going live.

## The two models (Admin → Settings → Taxes)

| | Disclosed agent (default) | Principal |
|---|---|---|
| Who supplies a seller's item | The seller | The platform |
| Customer invoices per order | One per supplier: the platform (store-owned items, Care+, store delivery, COD fee) **plus one per seller** (their items + their delivery fee) | One platform invoice with every line |
| Seller invoices | Issued by the platform on the seller's behalf, showing the seller's name and TRN and stating it was issued by the platform as disclosed agent (FTA guide VATGEC1; Executive Regulation Art. 59(11)) | – |
| Platform output VAT | Its own sales + commission | Everything |

The model is recorded on every document (`vatModel`), so changing it later never alters documents already issued. Don't switch mid-period.

If the disclosed-agent model is selected and no store TRN is set, the Taxes page, the Documents page and every platform document show a warning.

## Documents (`TaxDocument`, amounts in fils)

| Kind | When | Numbering |
|---|---|---|
| `SALES_INVOICE` | Order paid: `markOrderPaid` (card, Stripe, gift card, manual) and COD delivery (admin "Mark delivered" or the seller delivering the last parcel) | Platform: `INV-000001`. Seller: `SHOPCODE-INV-000001` (each seller has their own series) |
| `CREDIT_NOTE` | Any refund with an amount: the admin order page, returns, and support-case decisions | `CN-000001` / `SHOPCODE-CN-000001` |
| `COMMISSION_INVOICE` | Platform → seller. Issued **monthly** (cron) or **per order** on delivery (setting) | `COM-000001` |
| `COMMISSION_CREDIT` | A refund reduces a sale whose commission has already been invoiced | `COM-CN-000001` |

Rules the code enforces:

- **Gap-free numbers.** `DocumentSequence` is incremented inside the same database transaction that creates the document. A failure rolls both back, so no number is ever skipped.
- **Immutable.** Nothing updates or deletes a document except `einvoiceStatus`. Corrections are made with credit notes.
- **Idempotent.** Re-running any issuing step creates only what is missing: one sales invoice per order + supplier, one credit note set per refund, and one commission invoice per seller + period (or per seller order).
- **Never blocks orders.** Every hook uses a `…Safe` wrapper. On failure the order gets an `invoice_error` event, and staff can press **Issue missing** on the order page.
- **VAT maths.** Prices include VAT, so VAT = total − round(total ÷ 1.05), and each line's VAT is computed signed. The document's net + VAT = total exactly.
- **Non-VAT-registered seller.** The document is titled "Invoice" (not "Tax Invoice"), carries no VAT and no TRN, and states that the supplier is not VAT-registered.
- **Discounts** are treated as store-funded and split across the order's documents in proportion to their value (largest remainder, exact). **Gift cards are a means of payment, not a discount**: they never reduce an invoice. Σ invoice totals = amount charged + gift card.
- **Credit notes** always name and link the original invoice (Art. 60: `originalId`, and the line text "Refund against INV-…"). They take VAT in the original's proportion and can never credit more than is left on that invoice. Allocation works like this:
  - restocked items, or the case's item, decide which invoice is credited;
  - a support case for one seller credits only that seller's invoice;
  - otherwise the refund is split in proportion to what is left on each invoice, and any excess spills over to the others.
- **Commission** in the data is VAT-inclusive.
  - For **resident** sellers it is standard-rated: 5% VAT inside the amount.
  - For **non-resident** sellers (`Seller.resident = false`) it is **zero-rated** as an export of services. The document says so, and the ledger posts no `VAT_PAYABLE` on it (see finance.md).
  - Refunds credited before the commission is invoiced reduce the commission line ("net of refunds"). Refunds after invoicing produce a `COMMISSION_CREDIT`.
- For commission documents, `supplierType = PLATFORM` and **`supplierId` holds the seller the document is addressed to**. Documents can therefore be listed per seller without a schema change.

## Where documents appear

- **Customer.** "Invoices & credit notes" on the order page, plus links in the confirmation, delivery and refund emails. Links carry the order's signed key, so they work for guests on any device.
- **Printable page `/documents/[id]`** (bilingual English/Arabic). Who can open it:
  - staff with the *orders* or *sellers* permission;
  - the customer (as the order's owner, or holding `?k=`);
  - the seller who is the supplier or the recipient.

  Anyone else gets 404.
- **Admin → order.** The "Invoices & credit notes" card with **Issue missing**. "Invoices" (the old invoice page) now opens the only document directly, or lists several. The packing slip is unchanged.
- **Admin → Finance → Documents.** Filters, a formula-safe CSV, per-document XML, a ZIP of XML for the filtered commission documents, and a manual "Issue commission invoices for month".
- **Admin → Finance → VAT.** See below.
- **Seller → Invoices.** The seller's sales invoices and credit notes, and commission documents addressed to them, each with a CSV export.

## Seller VAT profile

- **Apply form.** The applicant states whether they are VAT-registered (if yes, a 15-digit TRN is required) and whether the business is UAE-based.
- **Seller → Shop settings → VAT details.** Changing the TRN clears `trnVerifiedAt`.
- **Admin → seller → VAT profile.** Staff can edit the registration, TRN and residence, and use **Mark TRN verified** after checking the TRN on the FTA's verification service. Admin TRN edits also clear the verification.

## VAT report (Admin → Finance → VAT)

The report is built from the documents issued in the chosen period (by default, last quarter). It shows:

- standard-rated supplies **by emirate**: platform sales by delivery emirate, and resident commission by the seller's emirate;
- platform sales;
- commission split into resident (5%) and zero-rated;
- credit-note adjustments, which are already included in the lines above;
- *for information*: sales made as agent for VAT-registered and non-registered sellers.

These agent sales are not the platform's supplies under the disclosed-agent model. A CSV export is available.

**The report supports, and does not replace, the FTA VAT return (VAT201).** File the return on the FTA portal, reviewed by your adviser.

## E-invoicing (PINT-AE)

`src/lib/einvoice.ts` produces UBL 2.1 XML shaped like the UAE PINT-AE (Peppol) profile for B2B documents, which today means commission invoices and commission credits to sellers:

- `CustomizationID urn:peppol:pint:billing-1@ae-1`;
- TRNs in `PartyTaxScheme`;
- tax category `S` (5%) or `Z` (0%, zero-rated);
- credit notes carry a `BillingReference` to the original.

Downloading a document marks it `EXPORTED`. UAE e-invoicing is exchanged through an **Accredited Service Provider (ASP)**. **Validate the XML with your ASP** before relying on it, because identifiers, code lists and mandatory fields follow the FTA/ASP specifications, which may change. Sending through the ASP (status `SENT`) is not automated.

## Cron

```
# 1st of each month (00:15 UTC = 04:15 UAE): last month's commission invoices (MONTHLY mode). Idempotent.
15 0 1 * *  curl -fsS -H "Authorization: Bearer $CRON_SECRET" https://your-domain/api/cron/invoices
```

The cron returns 403 until `CRON_SECRET` is set. A missed month can be issued from Finance → Documents.

## Retention

Keep tax documents and their supporting records for **at least 5 years** (longer for some real-estate-related records). Documents are never deleted by the app. Back up the database accordingly (see deploy docs).

## Code map

| | |
|---|---|
| `src/lib/taxDocuments.ts` | Issuing: `nextNumber`, `issueSalesInvoices`, `issueCreditNote`, `issueCommissionInvoices`, `onSellerOrderDelivered`, `…Safe` wrappers |
| `src/lib/docAccess.ts` | Who may view a document; signed customer links |
| `src/lib/taxReports.ts` | Document filters, CSV rows, `vatReport` |
| `src/lib/einvoice.ts`, `src/lib/zip.ts` | UBL XML and the ZIP bundle |
| `src/app/api/cron/invoices/route.ts` | Monthly commission invoicing |
| Hooks | `markOrderPaid` (lib/orders.ts), COD paths (actions/admin/orders.ts, actions/seller.ts), `performRefund` (components/admin/sales/refund.ts, with an optional `creditTarget`), `decideCase` (lib/cases.ts), `creditSellerEarnings` (lib/marketplace.ts) |
| Tests | `tests/vat.test.ts` |
