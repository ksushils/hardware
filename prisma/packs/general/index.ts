// General-merchandise starter pack: a small neutral demo shop for trying the platform. DEMO DATA.
import type { PrismaClient } from "@prisma/client";
import type { StarterPack } from "../types";

const categories = [
  { slug: "home-kitchen", name: "Home & Kitchen", nameAr: "المنزل والمطبخ", icon: "general/mug", description: "Everyday essentials for your home.", descriptionAr: "أساسيات يومية لمنزلك." },
  { slug: "fashion", name: "Fashion", nameAr: "الأزياء", icon: "general/tshirt", description: "Clothing and footwear.", descriptionAr: "ملابس وأحذية." },
  { slug: "beauty", name: "Beauty", nameAr: "الجمال", icon: "general/bottle", description: "Skincare and personal care.", descriptionAr: "العناية بالبشرة والعناية الشخصية." },
  { slug: "sports", name: "Sports", nameAr: "الرياضة", icon: "general/ball", description: "Gear for an active life.", descriptionAr: "معدات لحياة نشطة." },
];

type G = { name: string; nameAr: string; brand: string; cat: string; img: string; desc: string; descAr: string; option: [string, string]; values: [string, number, number][]; featured?: boolean };
const products: G[] = [
  { name: "Ceramic Coffee Mug 350ml", nameAr: "كوب قهوة سيراميك 350 مل", brand: "Hearth", cat: "home-kitchen", img: "mug", desc: "Dishwasher-safe stoneware mug.", descAr: "كوب حجري آمن لغسالة الصحون.", option: ["Colour", "اللون"], values: [["Navy", 35, 40], ["Sand", 35, 25]], featured: true },
  { name: "Table Lamp", nameAr: "مصباح طاولة", brand: "Lumo", cat: "home-kitchen", img: "lamp", desc: "Warm-light bedside lamp with fabric shade.", descAr: "مصباح بجانب السرير بإضاءة دافئة.", option: ["Colour", "اللون"], values: [["Walnut", 149, 10], ["Oak", 149, 8]] },
  { name: "Glass Storage Jars (Set of 3)", nameAr: "برطمانات زجاجية للتخزين (3 قطع)", brand: "Hearth", cat: "home-kitchen", img: "bottle", desc: "Airtight jars for the pantry.", descAr: "برطمانات محكمة الإغلاق للمؤونة.", option: ["Size", "الحجم"], values: [["Small", 59, 30], ["Large", 89, 20]] },
  { name: "Cotton Crew T-Shirt", nameAr: "تيشيرت قطني", brand: "Daily", cat: "fashion", img: "tshirt", desc: "Soft 100% cotton tee.", descAr: "تيشيرت ناعم من القطن 100%.", option: ["Size", "المقاس"], values: [["S", 49, 30], ["M", 49, 40], ["L", 49, 35], ["XL", 49, 15]], featured: true },
  { name: "Everyday Sneakers", nameAr: "حذاء رياضي يومي", brand: "Stride", cat: "fashion", img: "sneaker", desc: "Lightweight trainers for all-day comfort.", descAr: "حذاء خفيف للراحة طوال اليوم.", option: ["Size", "المقاس"], values: [["40", 199, 8], ["41", 199, 10], ["42", 199, 12], ["43", 199, 6]] },
  { name: "Linen Shirt", nameAr: "قميص كتان", brand: "Daily", cat: "fashion", img: "tshirt", desc: "Breathable linen for warm days.", descAr: "كتان يسمح بمرور الهواء للأيام الحارة.", option: ["Size", "المقاس"], values: [["M", 129, 12], ["L", 129, 10]] },
  { name: "Hydrating Face Cream 50ml", nameAr: "كريم وجه مرطب 50 مل", brand: "Bloom", cat: "beauty", img: "bottle", desc: "Daily moisturiser for all skin types.", descAr: "مرطب يومي لجميع أنواع البشرة.", option: ["Size", "الحجم"], values: [["50ml", 89, 25]], featured: true },
  { name: "Body Wash", nameAr: "غسول الجسم", brand: "Bloom", cat: "beauty", img: "bottle", desc: "Gentle, fragrance-free body wash.", descAr: "غسول لطيف خالٍ من العطور.", option: ["Size", "الحجم"], values: [["250ml", 29, 40], ["500ml", 49, 30]] },
  { name: "Sunscreen SPF 50", nameAr: "واقي شمس SPF 50", brand: "Bloom", cat: "beauty", img: "bottle", desc: "Lightweight, non-greasy sun protection.", descAr: "حماية خفيفة وغير دهنية من الشمس.", option: ["Size", "الحجم"], values: [["100ml", 69, 35]] },
  { name: "Football", nameAr: "كرة قدم", brand: "Pitch", cat: "sports", img: "ball", desc: "Match-quality size 5 football.", descAr: "كرة قدم مقاس 5 بجودة المباريات.", option: ["Size", "المقاس"], values: [["Size 4", 79, 15], ["Size 5", 89, 20]], featured: true },
  { name: "Water Bottle 750ml", nameAr: "زجاجة ماء 750 مل", brand: "Pitch", cat: "sports", img: "bottle", desc: "Insulated steel bottle keeps drinks cold for 24h.", descAr: "زجاجة فولاذية معزولة تحافظ على برودة المشروبات 24 ساعة.", option: ["Colour", "اللون"], values: [["Black", 69, 30], ["Green", 69, 20]] },
  { name: "Running Shoes", nameAr: "حذاء جري", brand: "Stride", cat: "sports", img: "sneaker", desc: "Cushioned running shoes.", descAr: "حذاء جري مبطن.", option: ["Size", "المقاس"], values: [["41", 259, 6], ["42", 259, 9], ["43", 259, 5]] },
];

const slugify = (s: string) => s.toLowerCase().replace(/["'()]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "");

const pack: StarterPack = {
  name: "general",
  description: "A small neutral demo shop (home, fashion, beauty, sports) for trying the platform.",
  settings: {
    storeName: "Demo Marketplace",
    storeNameAr: "سوق تجريبي",
    legalName: "Demo Marketplace LLC",
    email: "support@example.com",
    brand: { primary: "#2563eb", ink: "#0f172a", accent: "#e11d48" },
    modules: { conditionGrading: false, express: false, pcBuilder: false, tradeIn: false, carePlus: false, compare: true, blog: true, giftCards: true, questions: true },
    home: { categorySections: ["fashion"] },
    announcement: { enabled: true, text: "Demo store: free delivery on orders over AED 200", textAr: "متجر تجريبي: توصيل مجاني للطلبات فوق 200 درهم" },
    seo: { title: "Demo Marketplace UAE", description: "A demo marketplace built on the shared marketplace core." },
  },
  async run(db: PrismaClient) {
    const cats: Record<string, string> = {};
    for (const [i, c] of categories.entries()) cats[c.slug] = (await db.category.create({ data: { ...c, sortOrder: i } })).id;
    for (const [i, p] of products.entries()) {
      const image = `/img/general/${p.img}.svg`;
      await db.product.create({ data: {
        slug: slugify(p.name), name: p.name, nameAr: p.nameAr, brand: p.brand, description: p.desc, descriptionAr: p.descAr, image, categoryId: cats[p.cat], featured: !!p.featured,
        images: { create: [{ url: image, alt: p.name }] },
        options: { create: [{ name: p.option[0], nameAr: p.option[1], values: JSON.stringify(p.values.map((v) => v[0])) }] },
        variants: { create: p.values.map(([val, price, stock], j) => ({ title: val, option1: val, price, stock, position: j, sku: `GEN-${String(i + 1).padStart(3, "0")}-${val.replace(/[^A-Za-z0-9]/g, "").toUpperCase()}` })) },
      } });
    }
    const featured = await db.collection.create({ data: { handle: "best-sellers", title: "Best sellers", titleAr: "الأكثر مبيعًا", description: "Popular picks.", descriptionAr: "اختيارات شائعة.", type: "SMART", rules: JSON.stringify([{ field: "price", op: "lt", value: "150" }]), sortOrder: "BEST", showOnHome: true } });
    await db.discount.create({ data: { title: "Welcome 10%", code: "WELCOME10", method: "CODE", type: "PERCENT", value: 10, minType: "AMOUNT", minValue: 100, oncePerCustomer: true } });
    const about = { handle: "about", title: "About us", titleAr: "من نحن",
      body: "This is a demo marketplace. Replace this page with your own story in **Admin → Content → Pages**.",
      bodyAr: "هذا سوق تجريبي. استبدل هذه الصفحة بقصتك من **الإدارة ← المحتوى ← الصفحات**." };
    await db.page.upsert({ where: { handle: "about" }, update: about, create: about });
    return `${categories.length} categories, ${products.length} products, collection "${featured.title}", 1 discount`;
  },
};
export default pack;
