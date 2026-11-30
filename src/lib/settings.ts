import "server-only";
import { cache } from "react";
import { db } from "./db";

export type MenuItem = { label: string; labelAr: string; url: string };

export const DEFAULT_SETTINGS = {
  // ── Brand. Every marketplace built from this codebase sets these (Admin → Settings, or its starter pack). ──
  storeName: "Marketplace",
  storeNameAr: "السوق",
  legalName: "Marketplace Trading LLC",
  trn: "", // UAE VAT Tax Registration Number, printed on tax invoices
  email: "support@example.com",
  phone: "+971 4 000 0000",
  address: "Dubai, United Arab Emirates",
  addressAr: "دبي، الإمارات العربية المتحدة",
  hours: "Sun–Fri, 9:00–18:00",
  hoursAr: "الأحد–الجمعة، 9:00–18:00",
  currency: "AED",
  logoUrl: "", // empty = text logo built from storeName
  brand: {
    primary: "#15803d", // buttons, links, highlights (shades are generated)
    ink: "#0b1220", // dark backgrounds: top bar, footer, hero
    accent: "#ef4444", // sale badges
  },
  // ── Feature modules. Switch vertical-specific features on per marketplace. ──
  modules: {
    conditionGrading: false, // new/renewed condition grades, evidence labels, "x% vs new", grading guide
    express: false, // "Express next-day" listing, banner and nav link (only if you can really deliver next day)
    pcBuilder: false, // /build compatibility builder (electronics/PC parts only)
    tradeIn: false, // /trade-in estimator and Admin → Orders → Trade-ins
    carePlus: false, // paid extended-warranty add-on at product and cart
    compare: true, // product comparison
    blog: true,
    giftCards: true, // gift cards at checkout
    questions: true, // product Q&A
  },
  home: {
    categorySections: [] as string[], // category slugs shown as product rows on the homepage
  },
  // Text overrides: dictionary path → wording, e.g. { "home.whatIs": { en: "…", ar: "…" } }. Edited in Admin → Settings → Wording.
  copy: {} as Record<string, { en?: string; ar?: string }>,
  announcement: {
    enabled: false,
    text: "",
    textAr: "",
  },
  hero: {
    title: "Everything you need,",
    titleAr: "كل ما تحتاجه،",
    highlight: "from trusted sellers.",
    highlightAr: "من بائعين موثوقين.",
    subtitle: "Compare offers from approved sellers, with delivery, warranty and return terms shown upfront.",
    subtitleAr: "قارن العروض من بائعين معتمدين، مع عرض شروط التوصيل والضمان والإرجاع بوضوح.",
    videoUrl: "", // empty = plain colour hero; set a video in Admin → Settings → Theme
    posterUrl: "",
    overlayOpacity: 60,
  },
  tax: {
    rate: 5,
    included: true,
    label: "VAT",
    // Who is the supplier for VAT on items sold by marketplace sellers? Confirm with your tax adviser.
    //  DISCLOSED_AGENT: each seller is the supplier; the platform issues invoices on their behalf with the seller's name/TRN and charges VAT only on its commission.
    //  PRINCIPAL: the platform buys and resells; one platform invoice with the platform's TRN for every line.
    model: "DISCLOSED_AGENT" as "DISCLOSED_AGENT" | "PRINCIPAL",
    invoicePrefix: "INV",
    creditNotePrefix: "CN",
    commissionPrefix: "COM",
    commissionInvoicing: "MONTHLY" as "MONTHLY" | "PER_ORDER",
  },
  payouts: {
    schedule: "WEEKLY" as "WEEKLY" | "BIWEEKLY" | "MONTHLY" | "MANUAL",
    weekday: 1, // 0 = Sunday … 6 = Saturday (weekly / bi-weekly)
    monthDay: 1, // monthly
    autoCreateBatch: true, // the scheduled job creates a DRAFT batch for staff to approve
    reservePercent: 0, // default rolling reserve kept back from each payout
    bankChangeCooldownHours: 72, // payouts pause after bank details change, until confirmed and the cooldown passes
    provider: "MANUAL_BANK_TRANSFER" as "MANUAL_BANK_TRANSFER" | "STRIPE_CONNECT" | "TAP", // provider integrations plug in later
  },
  security: {
    requireStaff2fa: false, // force two-factor login for all admin/staff accounts
    requireSeller2fa: false, // force two-factor login for seller owners
  },
  checkout: {
    guestCheckout: true,
    cardEnabled: true,
    codEnabled: true,
    codFee: 10,
    codMax: 5000,
    orderNotes: true,
    marketingOptIn: true,
    bnplMessage: true,
  },
  warranty: { months: 12, carePlusPercent: 6, carePlusMin: 29, carePlusMonths: 24 },
  returnsDays: 14,
  social: { instagram: "", facebook: "", x: "", tiktok: "", youtube: "" },
  mainMenu: [] as MenuItem[], // extra header links (categories are listed automatically)
  footerMenu: [
    { label: "About Us", labelAr: "من نحن", url: "/pages/about" },
    { label: "Blog", labelAr: "المدونة", url: "/blog" },
    { label: "Terms & Conditions", labelAr: "الشروط والأحكام", url: "/pages/terms" },
    { label: "Privacy Policy", labelAr: "سياسة الخصوصية", url: "/pages/privacy" },
  ] as MenuItem[],
  seo: {
    title: "Marketplace UAE",
    description: "Shop from approved sellers across the UAE, with clear delivery, warranty and return terms.",
  },
  notifications: {
    orderConfirmation: true,
    shippingConfirmation: true,
    deliveryConfirmation: true,
    refundNotification: true,
    abandonedCart: true,
    backInStock: true,
    staffOrderAlert: true,
    staffEmail: "",
  },
  languages: { arabicEnabled: true, defaultLocale: "en" as "en" | "ar" },
  // Seller-shipped parcels: ETA = offer handling days + this courier window (business days)
  delivery: { carrierMinDays: 1, carrierMaxDays: 3 },
  // "Order within Xh for next-day delivery" countdown on Express products. Turn off (or change the cutoff) if your courier arrangement differs.
  express: { showCountdown: false, cutoffHour: 15, noDeliveryWeekdays: [6] as number[] /* 0 = Sunday … 6 = Saturday */ },
  marketplace: {
    enabled: true,
    defaultCommissionPercent: 10, // used when no CommissionRule / seller override matches
    autoApproveSellers: false,
    autoApproveProducts: false,
    minPayout: 100,
    holdDays: 14,
    licenceReminderDays: 30, // email sellers (and staff) this many days before their trade licence expires
    suspendOnLicenceExpiry: false, // automatically pause a seller's sales when the licence has expired // earnings become withdrawable this many days after delivery (covers the return window)
    sellerTerms: "Sellers must hold a valid UAE trade licence, ship within 2 business days and honour the marketplace's return policy.",
    sellerTermsAr: "يجب أن يمتلك البائع رخصة تجارية سارية في الإمارات، وأن يشحن خلال يومي عمل، وأن يلتزم بسياسة الإرجاع الخاصة بالسوق.",
  },
};
export type StoreSettings = typeof DEFAULT_SETTINGS;

function deepMerge<T>(base: T, over: unknown): T {
  if (!over || typeof over !== "object" || Array.isArray(over)) return (over as T) ?? base;
  const out: Record<string, unknown> = { ...(base as Record<string, unknown>) };
  for (const [k, v] of Object.entries(over as Record<string, unknown>)) {
    const b = (base as Record<string, unknown>)[k];
    out[k] = b && typeof b === "object" && !Array.isArray(b) ? deepMerge(b, v) : v;
  }
  return out as T;
}

/** Store settings merged over defaults. Cached per request. */
export const getSettings = cache(async (): Promise<StoreSettings> => {
  const row = await db.setting.findUnique({ where: { key: "store" } });
  if (!row) return DEFAULT_SETTINGS;
  try {
    return deepMerge(DEFAULT_SETTINGS, JSON.parse(row.value));
  } catch {
    return DEFAULT_SETTINGS;
  }
});

/** Deep-merges a partial patch into the stored settings. */
export async function updateSettings(patch: Partial<StoreSettings> | Record<string, unknown>) {
  const current = await getSettings();
  const next = deepMerge(current, patch);
  await db.setting.upsert({ where: { key: "store" }, update: { value: JSON.stringify(next) }, create: { key: "store", value: JSON.stringify(next) } });
  return next;
}

/** Replaces one top-level settings key entirely (no deep merge), e.g. so removed wording overrides really disappear. */
export async function replaceSetting<K extends keyof StoreSettings>(key: K, value: StoreSettings[K]) {
  const next = { ...(await getSettings()), [key]: value };
  await db.setting.upsert({ where: { key: "store" }, update: { value: JSON.stringify(next) }, create: { key: "store", value: JSON.stringify(next) } });
  return next;
}

/** Subset of settings needed by client-side price calculations. */
export function pricingConfig(s: StoreSettings) {
  return {
    taxRate: s.tax.rate,
    codFee: s.checkout.codFee,
    carePlusPercent: s.warranty.carePlusPercent,
    carePlusMin: s.warranty.carePlusMin,
  };
}
