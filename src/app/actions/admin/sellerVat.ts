"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { requirePermission } from "@/lib/auth";
import { logActivity } from "@/lib/activity";

const back = (id: string, q: Record<string, string>): never => redirect(`/admin/sellers/${id}?${new URLSearchParams(q)}`);

/** Staff edit of a seller's VAT profile. A changed TRN loses its verification. */
export async function adminUpdateSellerVat(fd: FormData) {
  const user = await requirePermission("sellers");
  const id = String(fd.get("id") ?? "");
  const seller = await db.seller.findUnique({ where: { id } });
  if (!seller) redirect("/admin/sellers?error=Seller%20not%20found");
  const vatRegistered = fd.get("vatRegistered") === "yes";
  const resident = fd.get("resident") !== "no";
  const trn = String(fd.get("trn") ?? "").replace(/\s/g, "") || null;
  if (trn && !/^\d{15}$/.test(trn)) back(id, { error: "TRN must be 15 digits." });
  if (vatRegistered && !trn) back(id, { error: "A VAT-registered seller needs a TRN." });
  const trnChanged = trn !== (seller.trn || null);
  await db.seller.update({ where: { id }, data: { vatRegistered, resident, trn, ...(trnChanged ? { trnVerifiedAt: null } : {}) } });
  await logActivity(user, "updated", "seller", `VAT profile of ${seller.shopName}: ${vatRegistered ? `registered, TRN ${trn}` : "not registered"}, ${resident ? "resident" : "non-resident"}`, id);
  revalidatePath(`/admin/sellers/${id}`);
  back(id, { msg: trnChanged && trn ? "VAT profile saved — verify the new TRN." : "VAT profile saved." });
}

/** Records that staff checked the seller's TRN (e.g. on the FTA TRN verification service). */
export async function markTrnVerified(fd: FormData) {
  const user = await requirePermission("sellers");
  const id = String(fd.get("id") ?? "");
  const seller = await db.seller.findUnique({ where: { id } });
  if (!seller?.trn) back(id, { error: "This seller has no TRN to verify." });
  await db.seller.update({ where: { id }, data: { trnVerifiedAt: new Date() } });
  await logActivity(user, "verified", "seller", `Marked TRN ${seller!.trn} of ${seller!.shopName} verified`, id);
  revalidatePath(`/admin/sellers/${id}`);
  back(id, { msg: "TRN marked verified." });
}
