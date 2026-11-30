"use server";
import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { requireSeller } from "@/lib/sellerAuth";

type FormState = { error?: string; ok?: string } | undefined;

/** Seller's own VAT profile. Changing the TRN clears its verification (staff re-check it before it's relied on). */
export async function updateMyVatProfile(_: FormState, fd: FormData): Promise<FormState> {
  const { seller } = await requireSeller();
  const vatRegistered = fd.get("vatRegistered") === "yes";
  const resident = fd.get("resident") !== "no";
  const trn = String(fd.get("trn") ?? "").replace(/\s/g, "");
  if (trn && !/^\d{15}$/.test(trn)) return { error: "TRN must be 15 digits." };
  if (vatRegistered && !trn) return { error: "Enter your 15-digit TRN, or choose “Not registered”." };
  const newTrn = vatRegistered ? trn : trn || null;
  const trnChanged = (newTrn || null) !== (seller.trn || null);
  await db.seller.update({ where: { id: seller.id }, data: { vatRegistered, resident, trn: newTrn || null, ...(trnChanged ? { trnVerifiedAt: null } : {}) } });
  revalidatePath("/seller/settings");
  return { ok: trnChanged && newTrn ? "Saved. Our team will verify your new TRN." : "VAT details saved." };
}
