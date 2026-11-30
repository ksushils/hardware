"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { requirePermission } from "@/lib/auth";
import { logActivity } from "@/lib/activity";
import { issueCommissionInvoices, issueCreditNote, issueSalesInvoices } from "@/lib/taxDocuments";

/** Issues any tax documents an order is missing (sales invoices, then credit notes for refunds that have none). */
export async function reissueMissingDocuments(fd: FormData) {
  const user = await requirePermission("orders");
  const number = String(fd.get("number") ?? "");
  const order = await db.order.findUnique({ where: { number }, include: { refunds: { orderBy: { createdAt: "asc" } } } });
  if (!order) redirect("/admin/orders?error=Order%20not%20found");
  let msg: string;
  try {
    const made = [...(await issueSalesInvoices(order.id))];
    for (const r of order.refunds) if (r.amount > 0) made.push(...(await issueCreditNote(r.id)));
    msg = made.length ? `Issued ${made.map((d) => d.number).join(", ")}` : "Nothing missing — all documents are already issued";
    if (made.length) await logActivity(user, "issued", "order", `Issued tax documents for order ${order.number}`, order.id);
  } catch (e) {
    redirect(`/admin/orders/${number}?error=${encodeURIComponent(`Could not issue documents: ${e instanceof Error ? e.message : e}`)}`);
  }
  revalidatePath(`/admin/orders/${number}`);
  redirect(`/admin/orders/${number}?msg=${encodeURIComponent(msg)}#documents`);
}

/** Runs commission invoicing for a chosen period (e.g. to catch up after the cron was down). Idempotent. */
export async function runCommissionInvoicing(fd: FormData) {
  const user = await requirePermission("sellers");
  const month = String(fd.get("month") ?? ""); // YYYY-MM (UAE)
  const m = /^(\d{4})-(\d{2})$/.exec(month);
  if (!m) redirect("/admin/finance/documents?error=Choose%20a%20month");
  const y = Number(m[1]), mo = Number(m[2]) - 1;
  const periodStart = new Date(Date.UTC(y, mo, 1) - 4 * 3600_000), periodEnd = new Date(Date.UTC(y, mo + 1, 1) - 4 * 3600_000);
  if (periodEnd > new Date()) redirect("/admin/finance/documents?error=" + encodeURIComponent("That month hasn't finished yet."));
  const docs = await issueCommissionInvoices({ periodStart, periodEnd });
  await logActivity(user, "issued", "finance", `Commission invoicing for ${month}: ${docs.length} invoice(s)`);
  redirect(`/admin/finance/documents?msg=${encodeURIComponent(docs.length ? `Issued ${docs.length} commission invoice(s) for ${month}` : `No new commission invoices for ${month}`)}`);
}
