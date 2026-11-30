import "server-only";
import type { TaxDocument } from "@prisma/client";
import { db } from "./db";
import { getUser } from "./auth";
import { hasPermission } from "./permissions";
import { orderAccessKey, verifyOrderKey } from "./orderAccess";
import { siteUrl } from "./site";

/**
 * Who may open a tax document:
 *  - staff with the "orders" or "sellers" permission;
 *  - the customer on the order (signed in as its owner, or holding the order's signed `?k=` key) — sales invoices / credit notes only;
 *  - the seller who is the supplier (seller invoices / credit notes) or the recipient (commission documents; supplierId = seller).
 * Everyone else gets null (the page answers 404 so documents can't be probed).
 */
export async function loadDocumentFor(id: string, key?: string | null): Promise<{ doc: TaxDocument; viewer: "staff" | "customer" | "seller"; orderNumber: string | null } | null> {
  const doc = await db.taxDocument.findUnique({ where: { id } });
  if (!doc) return null;
  const order = doc.orderId ? await db.order.findUnique({ where: { id: doc.orderId }, select: { number: true, userId: true } }) : null;
  const orderNumber = order?.number ?? null;
  const customerDoc = doc.kind === "SALES_INVOICE" || doc.kind === "CREDIT_NOTE";
  if (customerDoc && order && verifyOrderKey(order.number, key)) return { doc, viewer: "customer", orderNumber };
  const user = await getUser();
  if (!user) return null;
  if (hasPermission(user, "orders") || hasPermission(user, "sellers")) return { doc, viewer: "staff", orderNumber };
  if (customerDoc && order?.userId && order.userId === user.id) return { doc, viewer: "customer", orderNumber };
  if (doc.supplierId) {
    const seller = await db.seller.findUnique({ where: { userId: user.id }, select: { id: true } });
    if (seller && seller.id === doc.supplierId) return { doc, viewer: "seller", orderNumber };
  }
  return null;
}

/** Link a customer can open from any device (carries the order's signed key). */
export function customerDocumentUrl(docId: string, orderNumber: string, absolute = false) {
  return `${absolute ? siteUrl() : ""}/documents/${docId}?k=${orderAccessKey(orderNumber)}`;
}
