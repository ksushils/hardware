"use server";
import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { requirePermission, requireStaff } from "@/lib/auth";
import { hasPermission } from "@/lib/permissions";
import { logActivity } from "@/lib/activity";
import { updateSettings } from "@/lib/settings";

type FS = { error?: string; ok?: string } | undefined;

export async function saveSecurity(_: FS, fd: FormData): Promise<FS> {
  const user = await requirePermission("settings");
  await updateSettings({ security: { requireStaff2fa: fd.get("requireStaff2fa") === "on", requireSeller2fa: fd.get("requireSeller2fa") === "on" } });
  await logActivity(user, "updated", "settings", "Updated security settings");
  revalidatePath("/admin/settings/security");
  return { ok: "Settings saved." };
}

/** For a staff member or seller who lost their phone and their recovery codes. They set it up again at next sign-in. */
export async function resetUserTwoFactor(fd: FormData) {
  const me = await requireStaff();
  const u = await db.user.findUnique({ where: { id: String(fd.get("id") || "") } });
  if (!u || u.id === me.id) return;
  if (u.role === "ADMIN" && me.role !== "ADMIN") return;
  // staff accounts need the Staff permission; seller/customer accounts the Sellers permission
  if (!hasPermission(me, u.role === "CUSTOMER" ? "sellers" : "staff")) return;
  await db.user.update({ where: { id: u.id }, data: { totpEnabled: false, totpSecret: null, totpRecovery: null } });
  await logActivity(me, "updated", "staff", `Reset two-factor authentication for ${u.email}`, u.id);
  revalidatePath("/admin/settings/staff");
  revalidatePath("/admin/settings/security");
  revalidatePath("/admin/sellers", "layout");
}
