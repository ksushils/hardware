"use client";
import { createContext, useContext } from "react";
import type en from "@/i18n/en";

/** What client components may know about the current marketplace (never secrets). */
export type SiteInfo = {
  store: string; // store name in the current language
  modules: { conditionGrading: boolean; express: boolean; pcBuilder: boolean; tradeIn: boolean; carePlus: boolean; compare: boolean; blog: boolean; giftCards: boolean; questions: boolean };
  marketplace: boolean;
};
type Ctx = { locale: "en" | "ar"; t: typeof en; site: SiteInfo };
const I18nContext = createContext<Ctx | null>(null);

export function I18nProvider({ value, children }: { value: Ctx; children: React.ReactNode }) {
  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}
export function useI18n() {
  const v = useContext(I18nContext);
  if (!v) throw new Error("useI18n outside provider");
  return v;
}
/** Current marketplace's name and enabled modules, for client components. */
export function useSite() {
  return useI18n().site;
}
export function fmt(s: string, vars: Record<string, string | number>) {
  return s.replace(/\{(\w+)\}/g, (_, k) => String(vars[k] ?? ""));
}
