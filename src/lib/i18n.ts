import "server-only";
import { cookies } from "next/headers";
import { cache } from "react";
import en from "@/i18n/en";
import ar from "@/i18n/ar";
import { getSettings, type StoreSettings } from "./settings";

export type Locale = "en" | "ar";
export type Dict = typeof en;
export const LOCALE_COOKIE = "locale";

export const getLocale = cache(async (): Promise<Locale> => {
  const c = (await cookies()).get(LOCALE_COOKIE)?.value;
  const s = await getSettings();
  if (!s.languages.arabicEnabled) return "en";
  if (c === "ar" || c === "en") return c;
  return s.languages.defaultLocale;
});

/** Deep-copies a dictionary, putting the store name in place of {store} in every string. */
function brandDict<T>(node: T, store: string): T {
  if (typeof node === "string") return node.replace(/\{store\}/g, store) as T;
  if (Array.isArray(node)) return node.map((x) => brandDict(x, store)) as T;
  if (node && typeof node === "object") return Object.fromEntries(Object.entries(node).map(([k, v]) => [k, brandDict(v, store)])) as T;
  return node;
}

/** Applies Admin → Settings → Wording overrides ("home.whatIs" → text) onto string leaves of the dictionary. */
function applyCopy(dict: Dict, copy: StoreSettings["copy"], locale: Locale, store: string) {
  for (const [path, val] of Object.entries(copy ?? {})) {
    const text = (locale === "ar" ? val.ar : val.en)?.trim();
    if (!text) continue;
    const keys = path.split(".");
    let node: Record<string, unknown> = dict as unknown as Record<string, unknown>;
    for (const k of keys.slice(0, -1)) {
      const next = node?.[k];
      if (!next || typeof next !== "object") { node = undefined as never; break; }
      node = next as Record<string, unknown>;
    }
    const last = keys[keys.length - 1];
    if (node && typeof node[last] === "string") node[last] = text.replace(/\{store\}/g, store);
  }
  return dict;
}

export const getI18n = cache(async () => {
  const locale = await getLocale();
  const s = await getSettings();
  const store = locale === "ar" ? s.storeNameAr || s.storeName : s.storeName;
  const t = applyCopy(brandDict(locale === "ar" ? (ar as Dict) : en, store), s.copy, locale, store);
  return { locale, t, dir: locale === "ar" ? "rtl" : "ltr", store } as const;
});

/** Replace {name} placeholders. */
export function fmt(s: string, vars: Record<string, string | number>) {
  return s.replace(/\{(\w+)\}/g, (_, k) => String(vars[k] ?? ""));
}
