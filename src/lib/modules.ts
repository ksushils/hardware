import "server-only";
import { notFound } from "next/navigation";
import { getSettings, type StoreSettings } from "./settings";

export type ModuleKey = keyof StoreSettings["modules"];

export async function moduleOn(key: ModuleKey) {
  return (await getSettings()).modules[key];
}

/** Call at the top of a page/route that belongs to a module: 404s when the module is switched off for this marketplace. */
export async function requireModule(key: ModuleKey) {
  if (!(await moduleOn(key))) notFound();
}

/** Marketplace (multi-seller) features: seller sign-up, shops, seller portal. */
export async function requireMarketplace() {
  if (!(await getSettings()).marketplace.enabled) notFound();
}
