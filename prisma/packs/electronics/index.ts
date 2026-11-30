// Electronics / PC-hardware starter pack: reproduces the original TechRevive demo exactly (catalogue, collections,
// discounts, gift card, pages, articles, demo staff, demo sellers, commission rules, demo seller offers).
import type { PrismaClient } from "@prisma/client";
import bcrypt from "bcryptjs";
import type { StarterPack } from "../types";
import { articles, categories, N, pages, products, slugify, type V4 } from "./data";
import { seedOffers } from "./offers";
import copy from "./copy.json";

const pack: StarterPack = {
  name: "electronics",
  description: "Certified renewed and new PC hardware (the TechRevive demo): 13 categories, 36 products, demo sellers and offers.",
  defaultAdminEmail: "admin@techrevive.ae",
  settings: {
    storeName: "TechRevive",
    storeNameAr: "تك ريفايف",
    legalName: "TechRevive Trading LLC",
    email: "support@techrevive.ae",
    brand: { primary: "#15803d", ink: "#0b1220", accent: "#ef4444" },
    modules: { conditionGrading: true, express: true, pcBuilder: true, tradeIn: true, carePlus: true, compare: true, blog: true, giftCards: true, questions: true },
    home: { categorySections: ["graphics-cards"] },
    copy: copy as Record<string, { en?: string; ar?: string }>,
    announcement: {
      enabled: true,
      text: "LIMITED OFFER: 10% off your first order with code WELCOME10",
      textAr: "عرض محدود: خصم 10% على طلبك الأول باستخدام الكود WELCOME10",
    },
    hero: {
      title: "Premium PC hardware.",
      titleAr: "قطع كمبيوتر احترافية.",
      highlight: "Up to 60% off new.",
      highlightAr: "وفّر حتى 60% مقارنة بالجديد.",
      subtitle: "GPUs, CPUs, SSDs, monitors and gaming PCs. Every offer shows its condition, what was tested, and its warranty and return terms.",
      subtitleAr: "كروت شاشة، معالجات، أقراص SSD، شاشات وأجهزة ألعاب — كل عرض يوضح حالته وما تم اختباره وشروط الضمان والإرجاع.",
      videoUrl: "/video/hero.mp4",
      posterUrl: "/video/hero-poster.jpg",
    },
    footerMenu: [
      { label: "About Us", labelAr: "من نحن", url: "/pages/about" },
      { label: "Blog", labelAr: "المدونة", url: "/blog" },
      { label: "Sell / Trade-in", labelAr: "بِع أو استبدل", url: "/pages/sell" },
      { label: "Terms & Conditions", labelAr: "الشروط والأحكام", url: "/pages/terms" },
      { label: "Privacy Policy", labelAr: "سياسة الخصوصية", url: "/pages/privacy" },
    ],
    seo: {
      title: "TechRevive UAE: Certified Renewed & New PC Hardware",
      description: "Buy tested graphics cards, CPUs, SSDs, monitors, laptops and gaming PCs in Dubai and across the UAE. 12-month warranty, free delivery and 14-day returns.",
    },
    notifications: { staffEmail: "orders@techrevive.ae" },
    express: { showCountdown: true },
    marketplace: {
      sellerTerms: "Sellers must hold a valid UAE trade licence, ship within 2 business days, honour TechRevive's 14-day return policy and a minimum 3-month warranty on renewed items.",
      sellerTermsAr: "يجب أن يمتلك البائع رخصة تجارية سارية في الإمارات، وأن يشحن خلال يومي عمل، وأن يلتزم بسياسة الإرجاع خلال 14 يومًا وضمان لا يقل عن 3 أشهر على المنتجات المُجددة.",
    },
  },

  async run(db: PrismaClient) {
    const catMap: Record<string, { id: string; icon: string }> = {};
    for (const [i, c] of categories.entries()) {
      const row = await db.category.create({ data: { ...c, sortOrder: i } });
      catMap[c.slug] = { id: row.id, icon: c.icon };
    }

    const productIds: Record<string, string> = {};
    for (const p of products) {
      const slug = slugify(`${p.brand} ${p.name}`);
      const image = `/img/${catMap[p.cat].icon}.svg`;
      const conds = [...new Set(p.v.map((x) => x[0]))];
      const opt2Vals = p.opt2 ? [...new Set(p.v.map((x) => (x as V4)[1]))] : [];
      const created = await db.product.create({
        data: {
          slug, name: p.name, brand: p.brand, productType: p.type, description: p.desc, descriptionAr: p.descAr, specs: JSON.stringify(p.specs),
          image, categoryId: catMap[p.cat].id, priceNew: p.priceNew, featured: !!p.featured, express: !!p.express, tags: p.tags ?? "",
          seoTitle: `${p.brand} ${p.name}: Renewed & New | Buy in UAE`, seoDescription: p.desc.slice(0, 155),
          images: { create: [{ url: image, alt: `${p.brand} ${p.name}`, position: 0 }] },
          options: {
            create: [
              { name: "Condition", nameAr: "الحالة", position: 0, values: JSON.stringify(conds) },
              ...(p.opt2 ? [{ name: p.opt2.name, nameAr: p.opt2.nameAr, position: 1, values: JSON.stringify(opt2Vals) }] : []),
            ],
          },
          variants: {
            create: p.v.map((x, i) => {
              const [cond, o2, price, stock] = x.length === 4 ? x : [x[0], null, x[1], x[2]];
              return {
                title: o2 ? `${cond} / ${o2}` : cond, option1: cond, option2: o2, price, stock, position: i,
                comparePrice: cond === N ? (p.priceNew > price ? p.priceNew : null) : Math.round(price * 1.12),
                cost: Math.round(price * 0.72), weight: 1,
                sku: `TR-${String(products.indexOf(p) + 1).padStart(3, "0")}-${cond.replace(/\s/g, "")}${o2 ? "-" + o2.replace(/[^A-Za-z0-9]/g, "") : ""}`.toUpperCase(),
              };
            }),
          },
        },
      });
      productIds[slug] = created.id;
    }

    // Collections
    await db.collection.create({ data: { handle: "hot-deals", title: "Hot Deals", titleAr: "عروض ساخنة", description: "40% or more off the new price.", descriptionAr: "خصم 40% أو أكثر مقارنة بسعر الجديد.", type: "SMART", rules: JSON.stringify([{ field: "compareDiscount", op: "gt", value: "40" }]), sortOrder: "PRICE_ASC", showOnHome: true } });
    await db.collection.create({ data: { handle: "under-500", title: "Under AED 500", titleAr: "أقل من 500 درهم", description: "Upgrades that don't break the bank.", descriptionAr: "ترقيات بأسعار مناسبة.", type: "SMART", rules: JSON.stringify([{ field: "price", op: "lt", value: "500" }]), sortOrder: "PRICE_ASC", showOnHome: true } });
    await db.collection.create({ data: { handle: "team-red", title: "Team Red: AMD", titleAr: "فريق AMD", description: "Ryzen CPUs and Radeon GPUs.", descriptionAr: "معالجات رايزن وكروت راديون.", type: "SMART", rules: JSON.stringify([{ field: "vendor", op: "eq", value: "AMD" }]), sortOrder: "BEST" } });
    const streaming = await db.collection.create({ data: { handle: "streaming-setup", title: "Streaming Setup", titleAr: "تجهيزات البث", description: "Everything you need to go live.", descriptionAr: "كل ما تحتاجه لبدء البث المباشر.", type: "MANUAL", sortOrder: "MANUAL", showOnHome: true } });
    const streamSlugs = Object.keys(productIds).filter((s) => /odyssey|arctis|superlight|blackwidow|4070/.test(s));
    await db.collectionProduct.createMany({ data: streamSlugs.map((s, i) => ({ collectionId: streaming.id, productId: productIds[s], position: i })) });

    await db.discount.createMany({
      data: [
        { title: "Welcome 10%", code: "WELCOME10", method: "CODE", type: "PERCENT", value: 10, minType: "AMOUNT", minValue: 200, oncePerCustomer: true },
        { title: "AED 50 off over 500", code: "UAE50", method: "CODE", type: "FIXED", value: 50, minType: "AMOUNT", minValue: 500 },
        { title: "AED 75 off builds", code: "BUILD75", method: "CODE", type: "FIXED", value: 75, minType: "AMOUNT", minValue: 1000 },
        { title: "Free delivery", code: "FREESHIP", method: "CODE", type: "FREE_SHIPPING", value: 0 },
        { title: "5% off orders over AED 5,000", code: null, method: "AUTOMATIC", type: "PERCENT", value: 5, minType: "AMOUNT", minValue: 5000 },
      ],
    });
    await db.giftCard.create({ data: { code: "GIFT-DEMO-0100", initialValue: 100, balance: 100, note: "Demo gift card" } });

    // Pages (replace the core's neutral Terms/Privacy with the electronics demo texts) and articles
    for (const p of pages) {
      const data = { ...p, seoDescription: p.body.replace(/[#*_]/g, "").slice(0, 155) };
      await db.page.upsert({ where: { handle: p.handle }, update: data, create: data });
    }
    for (const [i, a] of articles.entries())
      await db.article.create({ data: { ...a, image: ["/img/gpu.svg", "/img/pc.svg", "/img/cpu.svg"][i], tags: "guides", publishedAt: new Date(Date.now() - i * 86400000 * 5) } });

    await db.user.upsert({
      where: { email: "staff@techrevive.ae" }, update: {},
      create: { email: "staff@techrevive.ae", name: "Warehouse Staff", role: "STAFF", permissions: "orders,products", password: await bcrypt.hash("staff12345", 10) },
    });

    // ───── Marketplace demo data ─────
    const sellerPw = await bcrypt.hash("seller12345", 10);
    const mkUser = (email: string, name: string) => db.user.upsert({ where: { email }, update: {}, create: { email, name, password: sellerPw } });
    const [u1, u2, u3] = await Promise.all([mkUser("seller1@example.com", "Omar Haddad"), mkUser("seller2@example.com", "Priya Nair"), mkUser("applicant@example.com", "Khalid Rahman")]);
    const licence = new Date(Date.now() + 300 * 86400000);
    const s1 = await db.seller.create({ data: {
      userId: u1.id, shopName: "GPU Souq", slug: "gpu-souq", status: "APPROVED", approvedAt: new Date(), email: "sales@gpusouq.ae", phone: "0501112233", emirate: "Dubai",
      address: "Al Ain Centre, Bur Dubai", trn: "100123456700003", tradeLicenseNo: "DED-889201", tradeLicenseExpiry: licence,
      about: "Dubai's graphics card specialists since 2016. Every card is benchmarked and re-pasted before shipping.",
      aboutAr: "متخصصون في كروت الشاشة في دبي منذ 2016. كل كرت يتم اختباره وتجديد معجونه الحراري قبل الشحن.",
      returnPolicy: "14-day returns on all items. Warranty: 6 months on renewed cards.", shippingPolicy: "Ships from Bur Dubai within 1 business day via Aramex.",
      bankName: "Emirates NBD", accountName: "GPU Souq Trading LLC", iban: "AE070331234567890123456", bankVerifiedAt: new Date(), ratingAvg: 4.8, ratingCount: 2,
    } });
    await db.seller.create({ data: {
      userId: u2.id, shopName: "Sharjah PC Hub", slug: "sharjah-pc-hub", status: "APPROVED", approvedAt: new Date(), email: "hello@sharjahpchub.ae", phone: "0562223344", emirate: "Sharjah",
      address: "Industrial Area 4, Sharjah", tradeLicenseNo: "SHJ-55120", tradeLicenseExpiry: licence,
      about: "Business laptops and office monitors, refurbished in-house with a 6-month warranty.", aboutAr: "لابتوبات أعمال وشاشات مكتبية مُجددة داخليًا مع ضمان 6 أشهر.",
      returnPolicy: "14-day returns. 6-month warranty.", shippingPolicy: "Dispatch within 2 business days. Free pickup in Sharjah.",
      bankName: "ADCB", accountName: "Sharjah PC Hub", iban: "AE460030000123456789012", bankVerifiedAt: new Date(),
    } });
    const s2 = await db.seller.findUniqueOrThrow({ where: { slug: "sharjah-pc-hub" } });
    await db.seller.create({ data: {
      userId: u3.id, shopName: "Abu Dhabi Gaming Gear", slug: "ad-gaming-gear", status: "PENDING", email: "khalid@adgear.ae", phone: "0503334455", emirate: "Abu Dhabi",
      address: "Mussafah M-10", tradeLicenseNo: "ADED-77231", tradeLicenseExpiry: licence, about: "Gaming peripherals and accessories.",
    } });
    const cat = async (slug: string) => (await db.category.findUniqueOrThrow({ where: { slug } })).id;
    type SP = { seller: string; name: string; brand: string; cat: string; icon: string; type: string; priceNew: number; desc: string; descAr: string; specs: Record<string, string>; v: [string, number, number][]; status?: string };
    const sellerProducts: SP[] = [
      { seller: s1.id, name: "GeForce RTX 3070 Ti 8GB", brand: "NVIDIA", cat: "graphics-cards", icon: "gpu", type: "Graphics Card", priceNew: 2299, desc: "Tested 3070 Ti, ex-gaming, re-pasted with new thermal pads.", descAr: "كرت 3070 Ti مُختبر، استخدام ألعاب، مع معجون ووسائد حرارية جديدة.", specs: { Memory: "8GB GDDR6X", TDP: "290W" }, v: [["Excellent", 1149, 3], ["Good", 999, 2]] },
      { seller: s1.id, name: "Radeon RX 6800 16GB", brand: "AMD", cat: "graphics-cards", icon: "gpu", type: "Graphics Card", priceNew: 2199, desc: "16GB VRAM for 1440p, fully benchmarked.", descAr: "ذاكرة 16GB لدقة 1440p ومختبر بالكامل.", specs: { Memory: "16GB GDDR6", TDP: "250W" }, v: [["Very Good", 1099, 2]] },
      { seller: s1.id, name: "GeForce RTX 2060 Super 8GB", brand: "NVIDIA", cat: "graphics-cards", icon: "gpu", type: "Graphics Card", priceNew: 1499, desc: "Budget 1080p card awaiting approval.", descAr: "كرت اقتصادي لدقة 1080p.", specs: { Memory: "8GB GDDR6" }, v: [["Good", 549, 4]], status: "PENDING" },
      { seller: s2.id, name: "Latitude 7420 (i7, 16GB, 512GB)", brand: "Dell", cat: "laptops", icon: "laptop", type: "Laptop", priceNew: 5499, desc: "Business ultrabook, battery health above 85%.", descAr: "لابتوب أعمال، صحة البطارية أعلى من 85%.", specs: { CPU: "Core i7-1185G7", RAM: "16GB", Storage: "512GB SSD", Display: "14\" FHD" }, v: [["Excellent", 2399, 4], ["Good", 1999, 3]] },
      { seller: s2.id, name: "P2422H 24\" IPS Monitor", brand: "Dell", cat: "monitors", icon: "monitor", type: "Monitor", priceNew: 899, desc: "Office monitor with height-adjustable stand.", descAr: "شاشة مكتبية مع قاعدة قابلة لتعديل الارتفاع.", specs: { Size: "24\"", Resolution: "1920x1080", Panel: "IPS" }, v: [["Very Good", 399, 8]] },
    ];
    for (const [i, sp] of sellerProducts.entries()) {
      const slug = `${sp.brand} ${sp.name}`.toLowerCase().replace(/["']/g, "").replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "");
      const image = `/img/${sp.icon}.svg`;
      await db.product.create({ data: {
        slug, name: sp.name, brand: sp.brand, productType: sp.type, description: sp.desc, descriptionAr: sp.descAr, specs: JSON.stringify(sp.specs), image,
        categoryId: await cat(sp.cat), priceNew: sp.priceNew, sellerId: sp.seller, approvalStatus: sp.status ?? "APPROVED",
        images: { create: [{ url: image, alt: sp.name }] },
        options: { create: [{ name: "Condition", nameAr: "الحالة", values: JSON.stringify(sp.v.map((x) => x[0])) }] },
        variants: { create: sp.v.map(([c, price, stock], j) => ({ title: c, option1: c, price, stock, position: j, sku: `MP-${String(i + 1).padStart(3, "0")}-${c.replace(/\s/g, "").toUpperCase()}` })) },
      } });
    }
    await db.commissionRule.createMany({ data: [
      { scope: "GLOBAL", type: "PERCENT", percent: 10 },
      { scope: "CATEGORY", categoryId: await cat("graphics-cards"), type: "PERCENT", percent: 7 },
    ] });
    // two published reviews for GPU Souq so the shop page has social proof
    const reviewer = await db.user.upsert({ where: { email: "buyer@example.com" }, update: {}, create: { email: "buyer@example.com", name: "Sara M.", password: sellerPw } });
    await db.sellerReview.create({ data: { sellerId: s1.id, userId: reviewer.id, rating: 5, comment: "Card arrived next day, exactly as described. Temps are great." } });
    await db.sellerReview.create({ data: { sellerId: s1.id, userId: s2.userId, rating: 5, comment: "Fair prices and quick replies on WhatsApp." } });
    await db.productQuestion.create({ data: { productId: (await db.product.findUniqueOrThrow({ where: { slug: "nvidia-geforce-rtx-4070-super-12gb" } })).id, name: "Ahmed", email: "ahmed@example.com", question: "Will this fit in a mini-ITX case?", answer: "It's a 2.5-slot, 267mm card — it fits most ITX cases that support 270mm+ GPUs.", answeredAt: new Date(), published: true } });

    // Demo seller offers on existing canonical products (labelled demo; remove before real trading)
    await seedOffers(db);
    return `${categories.length} categories, ${products.length} products, 4 collections, ${pages.length} pages, ${articles.length} articles, 3 demo sellers`;
  },
};
export default pack;
