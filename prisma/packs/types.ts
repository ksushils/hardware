import type { PrismaClient } from "@prisma/client";
import type { StoreSettings } from "../../src/lib/settings";

type DeepPartial<T> = { [K in keyof T]?: T[K] extends (infer U)[] ? U[] : T[K] extends object ? DeepPartial<T[K]> : T[K] };

/**
 * A starter pack turns an empty database into a ready marketplace: its Settings (brand, colours, modules, wording)
 * plus optional starter catalogue/content. Packs never contain code paths for the app — only data.
 */
export type StarterPack = {
  name: string;
  description: string;
  /** Default admin login email when ADMIN_EMAIL is not set (demo packs only). */
  defaultAdminEmail?: string;
  /** Merged over DEFAULT_SETTINGS and stored in Setting("store"). */
  settings: DeepPartial<StoreSettings>;
  /** Creates the pack's data. The core seed has already created the admin user, core pages and shipping rates. */
  run(db: PrismaClient): Promise<string>;
};
