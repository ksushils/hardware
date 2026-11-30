# Marketplace Core

One codebase for many marketplaces. Each marketplace (a **site**) runs this same code with its own database, domain,
brand, colours, modules and wording. Improvements are made once here and reach every site on its next deploy.
The first marketplace built on it is **TechRevive** (certified renewed and new PC hardware in the UAE), now available
as the `electronics` starter pack.

Bilingual (English / Arabic RTL), Shopify-style admin, Webkul-style multi-seller marketplace.

**Stack:** Next.js 15 (App Router, Server Actions) · TypeScript · Tailwind · Prisma (SQLite, versioned migrations) · Stripe · ExcelJS · Vitest

| I want to… | Read |
|---|---|
| Launch a new marketplace | [docs/new-marketplace.md](docs/new-marketplace.md) |
| Understand what a site is made of | [sites/README.md](sites/README.md) |
| Change the database schema safely | [docs/migrations.md](docs/migrations.md) |
| See what's ready for launch | [docs/launch-readiness.md](docs/launch-readiness.md) |

**Rules:** never change code for one marketplace; brand, wording and content live in each site's database (Admin →
Settings); vertical features are modules switched on per site; schema changes always ship with a migration.

## Quick start (local)

```bash
npm install
cp .env.example .env                    # set AUTH_SECRET
SEED_PACK=general npm run setup         # migrations + demo shop (packs: empty | general | electronics)
npm run dev                             # http://localhost:3000
```

Starter packs:
- `empty`: no demo data. Use it for real launches.
- `general`: a small neutral demo shop.
- `electronics`: the full TechRevive demo, with these logins:

| Role | Login | Where |
|---|---|---|
| Store owner (all permissions) | `admin@techrevive.ae` / `admin12345` (or your `ADMIN_EMAIL`) | `/admin` |
| Staff (orders + products only) | `staff@techrevive.ae` / `staff12345` | `/admin` |
| Marketplace seller | `seller1@example.com` / `seller12345` | `/seller` |

Electronics demo codes: `WELCOME10`, `UAE50`, `BUILD75`, `FREESHIP` · gift card `GIFT-DEMO-0100` · demo card `4242 4242 4242 4242` (decline: `4000 0000 0000 0002`).

## Feature modules (Admin → Settings, per site)
`conditionGrading` (renewed/used grades, evidence labels, "x% vs new", grading guide) · `pcBuilder` · `tradeIn` · `carePlus`
(extended-warranty add-on) · `compare` · `blog` · `giftCards` · `questions`. The multi-seller marketplace is switched with
`marketplace.enabled`.

## Storefront
- **Arabic and English** with full RTL layout and an Arabic font. Switch with `?lang=ar` or the header toggle. Products, categories, collections, pages, blog and settings all have Arabic fields.
- **Homepage background video** (an original looping animation in `public/video`, replaceable in Admin → Settings → Theme). It respects reduced-motion settings and has a pause button.
- **Revibe-style filters:** condition, every variant option (capacity, colour…), searchable brand list, category, price range and presets, in stock, rating. Facet counts update live, active filters show as chips, mobile gets a filter drawer, and URLs are shareable.
- **Live search** with product previews, prices and discounts.
- **Products:**
  - Up to 3 options with a variant matrix and per-variant images.
  - "-X% vs new" is compared against the matching new variant.
  - Pay-in-4 messaging, Care+ extended warranty, an "order within Xh for delivery tomorrow" countdown, honest low-stock and "sold this week" badges, and a sticky add-to-cart bar.
  - Image gallery with zoom, reviews with store replies, product Q&A, back-in-stock alerts, compare, recently viewed.
- **PC Builder** (`/build`): checks socket, DDR type, cooler socket support, case form factor and PSU wattage headroom; shows savings vs new; shareable link; adds the whole build to the cart.
- **Trade-in estimator** (`/trade-in`): instant cash or store-credit (+10%) estimate and collection booking.
- **Cart and checkout:**
  - Guest or account checkout, saved addresses, shipping rates by emirate (standard, express next-day, same-day Dubai).
  - Discount codes plus automatic discounts, gift cards, cash on delivery with fee and limit, Stripe or the demo gateway.
  - "Save for later", abandoned-checkout capture and a recovery link.
- **Accounts:** profile and language, password reset, orders with tracking, returns (RMA), addresses, a wishlist with **move to cart / move all**, newsletter.
- **Content:** CMS pages, blog with RSS, help center with FAQ.
- **SEO:**
  - `sitemap.xml` with Arabic alternates, `robots.txt`, canonical URLs, Open Graph.
  - JSON-LD structured data: Organization, WebSite search, Product/Offer (refurbished vs new condition), AggregateRating, BreadcrumbList, BlogPosting, FAQPage, Store.
  - Per-item SEO fields and Shopify-style **URL redirects**.
- WhatsApp chat button and UAE details throughout: AED, 5% VAT included, the 7 emirates, UAE phone validation, TRN on tax invoices.

## Admin (Shopify-style, `/admin`)
- **Orders:**
  - List: tabs, filters, bulk actions, CSV export.
  - Detail: fulfil with tracking, mark delivered or paid, partial or full refunds with restock (refunded through Stripe when paid by Stripe), cancel, notes, tags, timeline.
  - Printable **UAE tax invoice** and packing slip.
  - Also: **draft orders** with emailed pay-links, **abandoned checkouts** with recovery emails, **returns**, **trade-ins**.
- **Products:**
  - Editor: English/Arabic content, media library, options and variants (price, compare-at, cost and margin, SKU, barcode, stock, weight, inventory policy), SEO, duplicate.
  - List: bulk actions.
  - Also: **collections** (manual and smart rules), **inventory** with an adjustment log, **gift cards**, **review moderation**, **Q&A**.
  - **Bulk import/export from Excel (.xlsx) and CSV:** Shopify-style one row per variant, downloadable template, preview with per-row validation, create or update by handle.
- **Customers:** profiles, stats, tags and notes, disable, password reset, export. Plus subscribers.
- **Discounts:** percentage, fixed, free shipping, buy X get Y; code or automatic; applies to products or collections; minimum spend or quantity; usage limits; schedule.
- **Content:** pages, blog, navigation menus, files (media library), URL redirects.
- **Analytics:** sales, net, profit (from cost), AOV, returning-customer rate, sales over time, and sales by product, category, vendor, emirate or payment method, all with CSV export. Plus a dashboard with a to-do list and activity feed.
- **Settings:** store details and TRN, theme (announcement bar, hero text, video), checkout and payments, shipping rates by emirate, taxes, languages, notifications with an email log, **staff accounts with permissions**, activity log, marketplace settings.

## Marketplace (Webkul-style)
- **Become a seller** (`/become-a-seller`): application with trade licence, TRN and IBAN; admin approval; emails.
- **Seller shop pages** (`/sellers/[slug]`) and a directory: "Sold by" on products and cart, seller ratings, contact-seller form, vacation mode, policies.
- **Seller portal** (`/seller`): dashboard, products (admin approval workflow), orders with fulfilment and tracking, earnings ledger, payout requests, reviews, messages, shop settings.
- **Commission engine:** rules by global / category / seller / product (percent, fixed or both), plus a per-seller override. A snapshot is taken on every order line. Orders split into per-seller sub-orders; earnings are credited on delivery and held for the return window; refunds debit sellers proportionally.
- **Admin:** seller approval, suspension and override, product approval queue, payouts (mark paid with bank reference), commission rules, seller review moderation.

## Marketplace v2 (offers, shipments, cases, ledger)
- **Offers:** one product page, several sellers' offers, ranked transparently (`/grading#ranking`). Condition, battery, repairs, accessories, unit photos and warranty/returns per offer, each labelled seller-declared / verified / not supplied. `docs/offers.md`
- **Shipments and seller import:** each seller's items ship as their own shipment with their own fee and ETA. Sellers bulk-upload offers from Excel/CSV at `/seller/import`. `docs/shipments-and-import.md`
- **Support cases:** buyers open order-linked cases (`/account/cases`), sellers respond (`/seller/cases`), staff decide (`/admin/cases`), with SLA escalation, private notes and private evidence. `docs/support-cases.md`
- **Finance:** immutable double-entry ledger, reconciliation and seller statements (`/admin/finance`, `/seller/statements`). `docs/finance.md`
- **Security:** private document storage, rate limiting, security headers, verified-buyer reviews. Run `npm test` for the 28 automated tests; CI runs on every push.
- **Launch status:** see `docs/launch-readiness.md` for what is built versus what still needs your decisions (payments provider, courier, legal review, demo data removal).

## Production checklist
1. **Database:** set `provider = "postgresql"` in `prisma/schema.prisma`, set `DATABASE_URL`, run `npx prisma db push`.
2. **Secrets:** set `AUTH_SECRET` and `NEXT_PUBLIC_SITE_URL`.
3. **Stripe:** set `STRIPE_SECRET_KEY`; add a webhook at `/api/stripe/webhook` for `checkout.session.completed` and `checkout.session.expired`, and set `STRIPE_WEBHOOK_SECRET`.
3b. **Demo card page:** it stays on while no Stripe key is set (for testing). Set `DISABLE_DEMO_PAYMENTS=1` for real trading.
4. **Email:** set `RESEND_API_KEY` (until then, all emails are visible in Admin → Settings → Notifications).
5. **Uploads:** they go to `public/uploads`. On serverless hosts, switch `src/lib/uploads.ts` to S3, R2 or Vercel Blob.
6. **Not yet integrated:** Tabby/Tamara BNPL (needs merchant accounts; messaging is in place) and automatic seller payouts (Stripe Connect).
7. **Legal:** have Terms, Privacy and the seller terms reviewed (UAE PDPL, consumer protection).

## Deploying (one or many marketplaces per server)
`deploy/deploy.sh` installs or updates **one site**, named by `SITE`. Several sites can share a server: each gets
`/var/www/<SITE>` (code), `/var/www/<SITE>-data` (database, uploads, private files, `.env`), its own port, PM2 process,
nginx site, HTTPS certificate and cron line.

```bash
# check the server, then launch a new marketplace
SITE=homeware DOMAIN=shop.example.com SEED_PACK=empty bash deploy/new-site.sh
SITE=homeware DOMAIN=shop.example.com SEED_PACK=empty bash deploy.sh
# update an existing marketplace (pulls the latest core, applies migrations, rebuilds, restarts that site only)
SITE=homeware bash /var/www/homeware/deploy/deploy.sh
```

It deploys the `marketplace-core` branch by default (`BRANCH=` to change). The repo is private, so the server needs a
GitHub deploy key, or set `REPO=https://<token>@github.com/ksushils/hardware.git`. Full guide:
[docs/new-marketplace.md](docs/new-marketplace.md).
