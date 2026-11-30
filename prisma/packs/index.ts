import type { StarterPack } from "./types";
import empty from "./empty";
import general from "./general";
import electronics from "./electronics";

/** All starter packs. Add a new vertical by creating prisma/packs/<name>/index.ts and listing it here. */
export const PACKS: Record<string, StarterPack> = { empty, general, electronics };
