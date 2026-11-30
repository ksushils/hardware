import "server-only";
import { db } from "./db";
import { getSettings } from "./settings";
import { sendEmail, btn } from "./mailer";
import { siteUrl } from "./site";

/** Trade licence state for badges and filters. Pure. */
export type LicenceState = "OK" | "EXPIRING" | "EXPIRED" | "MISSING";
export function licenceState(expiry: Date | null | undefined, now = new Date(), reminderDays = 30): LicenceState {
  if (!expiry) return "MISSING";
  if (expiry.getTime() < now.getTime()) return "EXPIRED";
  if (expiry.getTime() - now.getTime() <= reminderDays * 86400_000) return "EXPIRING";
  return "OK";
}

const REMIND_EVERY_DAYS = 7;
const fmtDate = (d: Date) => d.toLocaleDateString("en-AE", { timeZone: "Asia/Dubai", day: "numeric", month: "short", year: "numeric" });

/** Prisma filter for sellers whose licence expires within `days` (or already has). */
export const licenceDueWhere = (days: number, now = new Date()) => ({ tradeLicenseExpiry: { not: null, lte: new Date(now.getTime() + days * 86400_000) } });

/**
 * Daily job: email sellers whose trade licence is expiring (or expired) at most once a week, send staff one
 * digest, and — if the setting is on — suspend sellers whose licence has expired.
 */
export async function remindLicences(now = new Date()) {
  const s = await getSettings();
  const days = s.marketplace.licenceReminderDays;
  const sellers = await db.seller.findMany({ where: { status: "APPROVED", ...licenceDueWhere(days, now) }, orderBy: { tradeLicenseExpiry: "asc" } });
  let reminded = 0, suspended = 0;
  const digest: string[] = [];
  for (const seller of sellers) {
    const expiry = seller.tradeLicenseExpiry!;
    const expired = expiry < now;
    digest.push(`<li>${seller.shopName}: ${expired ? "expired" : "expires"} ${fmtDate(expiry)}</li>`);
    if (expired && s.marketplace.suspendOnLicenceExpiry) {
      await db.seller.update({ where: { id: seller.id }, data: { status: "SUSPENDED", rejectionReason: `Trade licence expired on ${fmtDate(expiry)}. Upload your renewed licence to reopen your shop.`, licenceReminderAt: now } });
      await sendEmail(seller.email, "Your shop is paused: trade licence expired", `<p>Your trade licence expired on <b>${fmtDate(expiry)}</b>, so ${seller.shopName} is paused and its products can't be bought.</p><p>Send us your renewed licence and we'll reopen your shop. Your earned balance is not affected.</p>${btn(`${siteUrl()}/seller/status`, "View shop status")}`, "seller_licence_suspended");
      suspended++;
      continue;
    }
    if (seller.licenceReminderAt && now.getTime() - seller.licenceReminderAt.getTime() < REMIND_EVERY_DAYS * 86400_000) continue;
    const daysLeft = Math.ceil((expiry.getTime() - now.getTime()) / 86400_000);
    await sendEmail(
      seller.email,
      expired ? "Your trade licence has expired" : `Your trade licence expires in ${daysLeft} day${daysLeft === 1 ? "" : "s"}`,
      `<p>Our records show the trade licence for <b>${seller.shopName}</b> ${expired ? "expired" : "expires"} on <b>${fmtDate(expiry)}</b>.</p><p>Please renew it and send us the new licence so your shop keeps selling without interruption.</p>${btn(`${siteUrl()}/seller/settings`, "Open seller portal")}`,
      "seller_licence_reminder",
    );
    await db.seller.update({ where: { id: seller.id }, data: { licenceReminderAt: now } });
    reminded++;
  }
  if (digest.length && s.notifications.staffEmail && (reminded || suspended)) {
    await sendEmail(s.notifications.staffEmail, `Seller licences: ${digest.length} expiring or expired`, `<p>These sellers' trade licences need renewing:</p><ul>${digest.join("")}</ul>${suspended ? `<p>${suspended} seller(s) were paused automatically.</p>` : ""}${btn(`${siteUrl()}/admin/sellers?licence=due`, "Review sellers")}`, "staff_licence_digest");
  }
  return { checked: sellers.length, reminded, suspended };
}
