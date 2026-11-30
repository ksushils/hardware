// Seeds a marketplace database: core data (admin, core pages, shipping rates) + one STARTER PACK.
//   SEED_PACK=general     npx tsx prisma/seed.ts   (default: general)
//   SEED_PACK=electronics npx tsx prisma/seed.ts   (the TechRevive demo)
//   SEED_PACK=empty       npx tsx prisma/seed.ts   (real launches: no demo data)
// WARNING: this WIPES catalogue, orders, sellers, ledger and settings first. It refuses to run against a store that has
// orders (SEED_FORCE=1 overrides) or when NODE_ENV=production (SEED_ALLOW_PRODUCTION=1 overrides, for a first install).
import { PrismaClient } from "@prisma/client";
import bcrypt from "bcryptjs";
import { PACKS } from "./packs";

const db = new PrismaClient();

function corePages(store: string) {
  return [
    { handle: "terms", title: "Terms & Conditions", titleAr: "الشروط والأحكام",
      body: `*Template text. Have it reviewed by a legal adviser before you launch.*

## Orders and pricing
All prices are in UAE Dirhams (AED) and include VAT. ${store} may cancel orders affected by pricing errors or stock unavailability, with a full refund.

## Sellers
Products may be sold by ${store} or by independent sellers. The seller of each item is shown on the product page, at checkout and on your invoice.

## Payments
Card payments are processed by a PCI-DSS compliant payment provider. ${store} never stores full card details.

## Returns and warranty
Return and warranty terms are shown on each offer before you buy, and are saved with your order.

## Governing law
These terms are governed by the laws of the United Arab Emirates.`,
      bodyAr: `*نص نموذجي — يجب مراجعته من مستشار قانوني قبل الإطلاق.*

## الطلبات والأسعار
جميع الأسعار بالدرهم الإماراتي وتشمل ضريبة القيمة المضافة. يحق لـ ${store} إلغاء الطلبات المتأثرة بأخطاء التسعير أو نفاد المخزون مع استرداد كامل.

## البائعون
قد تُباع المنتجات من ${store} أو من بائعين مستقلين، ويظهر البائع في صفحة المنتج وعند الدفع وفي الفاتورة.

## الدفع
تتم معالجة المدفوعات عبر مزود دفع متوافق مع PCI-DSS، ولا يحتفظ ${store} ببيانات البطاقة.

## الإرجاع والضمان
تُعرض شروط الإرجاع والضمان في كل عرض قبل الشراء وتُحفظ مع طلبك.

## القانون الحاكم
تخضع هذه الشروط لقوانين دولة الإمارات العربية المتحدة.` },
    { handle: "privacy", title: "Privacy Policy", titleAr: "سياسة الخصوصية",
      body: `*Template text. Align it with the UAE Personal Data Protection Law (PDPL) before you launch.*

${store} collects the information needed to process your orders: name, email, phone, delivery address and order history. Payment details are handled by the payment provider and are not stored by ${store}.

We use essential cookies to keep you signed in and remember your cart and language. We do not sell your personal data.

To request access to or deletion of your data, contact us using the details on this site.`,
      bodyAr: `*نص نموذجي — يجب مواءمته مع قانون حماية البيانات الشخصية في الإمارات قبل الإطلاق.*

يجمع ${store} المعلومات اللازمة لمعالجة طلباتك: الاسم والبريد الإلكتروني والهاتف وعنوان التوصيل وسجل الطلبات. تتم معالجة بيانات الدفع لدى مزود الدفع ولا يحتفظ بها ${store}.

نستخدم ملفات تعريف الارتباط الأساسية لإبقائك مسجلاً وتذكر سلتك ولغتك. لا نبيع بياناتك.

لطلب الوصول إلى بياناتك أو حذفها تواصل معنا عبر بيانات الاتصال في الموقع.` },
    { handle: "returns", title: "Returns & Refunds", titleAr: "الإرجاع والاسترداد",
      body: `*Template text. Set your real policy before you launch.*

Each offer shows its own return window and conditions before you buy; those terms are saved with your order and cannot be reduced later.

To return an item, open your order in **My account → Orders** and choose "Request a return", or open a support case.

Refunds go back to the original payment method once the item has been received and checked.`,
      bodyAr: `*نص نموذجي — حدد سياستك الفعلية قبل الإطلاق.*

يعرض كل عرض مدة الإرجاع وشروطه قبل الشراء، وتُحفظ هذه الشروط مع طلبك ولا يمكن تقليلها لاحقًا.

لإرجاع منتج افتح طلبك من **حسابي ← الطلبات** واختر "طلب إرجاع"، أو افتح طلب دعم.

يُسترد المبلغ إلى وسيلة الدفع الأصلية بعد استلام المنتج وفحصه.` },
  ];
}

async function main() {
  const packName = (process.env.SEED_PACK || "general").trim();
  const pack = PACKS[packName];
  if (!pack) throw new Error(`Unknown SEED_PACK "${packName}". Available: ${Object.keys(PACKS).join(", ")}`);
  if (process.env.NODE_ENV === "production" && process.env.SEED_ALLOW_PRODUCTION !== "1")
    throw new Error("Refusing to seed with NODE_ENV=production. Set SEED_ALLOW_PRODUCTION=1 only for a first install on an empty database.");
  const orders = await db.order.count().catch(() => 0);
  if (orders > 0 && process.env.SEED_FORCE !== "1")
    throw new Error(`This database has ${orders} orders. Seeding would wipe them. Set SEED_FORCE=1 only if this is a disposable demo database.`);

  // Wipe (the ledger is append-only via DB triggers, so drop them for the wipe and re-apply after)
  const { dropLedgerTriggers, applyLedgerTriggers } = await import("../scripts/apply-ledger-triggers");
  await dropLedgerTriggers(db);
  const tables = ["ledgerLine", "ledgerTransaction", "taxDocument", "documentSequence", "caseMessage", "supportCase", "privateFile", "tradeIn", "sellerTransaction", "payout", "payoutBatch", "sellerReview", "sellerMessage", "productQuestion", "commissionRule", "orderEvent", "refund", "returnRequest", "orderItem", "sellerOrder", "order", "review", "wishlistItem", "stockAlert", "inventoryAdjustment", "collectionProduct", "collection",
    "variant", "productOption", "productImage", "product", "seller", "category", "discount", "giftCard", "checkout", "page", "article", "shippingRate", "activityLog", "emailLog", "subscriber", "redirect", "setting"] as const;
  for (const t of tables) await (db[t] as unknown as { deleteMany: () => Promise<unknown> }).deleteMany();

  // Settings for this marketplace (merged over the code defaults at runtime)
  await db.setting.create({ data: { key: "store", value: JSON.stringify(pack.settings) } });
  const store = pack.settings.storeName ?? "the marketplace";

  // Core data every marketplace needs
  for (const p of corePages(store)) await db.page.create({ data: { ...p, seoDescription: p.body.replace(/[#*_]/g, "").slice(0, 155) } });
  await db.shippingRate.createMany({
    data: [
      { name: "Standard delivery", nameAr: "توصيل عادي", price: 15, freeAbove: 200, deliveryDays: "2-4", position: 0 },
      { name: "Express next-day", nameAr: "توصيل سريع في اليوم التالي", price: 25, expressOnly: true, deliveryDays: "1", position: 1 },
      { name: "Same-day (Dubai)", nameAr: "توصيل في نفس اليوم (دبي)", emirates: "Dubai", price: 35, expressOnly: true, deliveryDays: "0", position: 2 },
    ],
  });
  const email = (process.env.ADMIN_EMAIL || pack.defaultAdminEmail || "admin@example.com").toLowerCase();
  const pw = process.env.ADMIN_PASSWORD || "admin12345";
  await db.user.upsert({ where: { email }, update: { role: "ADMIN" }, create: { email, name: "Store Owner", role: "ADMIN", password: await bcrypt.hash(pw, 10) } });

  const summary = await pack.run(db);
  await applyLedgerTriggers(db);
  console.log(`Seeded pack "${pack.name}" (${summary}). Admin: ${email}`);
}

main()
  .catch((e) => { console.error(e instanceof Error ? e.message : e); process.exitCode = 1; })
  .finally(() => db.$disconnect());
