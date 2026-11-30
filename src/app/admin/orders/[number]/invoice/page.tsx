import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { requirePermission } from "@/lib/auth";
import { db } from "@/lib/db";
import { PageHeader, Card } from "@/components/admin/ui";

export const metadata = { title: "Invoices" };

// Invoices are now immutable tax documents (one per supplier) — see /documents/[id]. This page opens the only
// invoice directly, or lists them when an order has several (marketplace sellers, credit notes).
export default async function Invoice({ params }: { params: Promise<{ number: string }> }) {
  await requirePermission("orders");
  const { number } = await params;
  const order = await db.order.findUnique({ where: { number }, select: { id: true, number: true } });
  if (!order) notFound();
  const docs = await db.taxDocument.findMany({ where: { orderId: order.id }, orderBy: [{ issuedAt: "asc" }, { number: "asc" }] });
  if (docs.length === 1) redirect(`/documents/${docs[0].id}`);
  return (
    <>
      <PageHeader back={`/admin/orders/${number}`} title={`Invoices for ${number}`} actions={<Link href={`/admin/orders/${number}/packing-slip`} className="btn-a">Packing slip</Link>} />
      <Card>
        {docs.length === 0 ? (
          <p className="text-sm text-slate-500">No invoice has been issued yet — invoices are issued when the order is paid. Use “Issue missing” on the <Link className="underline" href={`/admin/orders/${number}#documents`}>order page</Link>.</p>
        ) : (
          <ul className="divide-y divide-slate-100 text-sm">
            {docs.map((d) => (
              <li key={d.id} className="flex justify-between py-2"><Link className="font-medium hover:underline" href={`/documents/${d.id}`}>{d.number}</Link><span className="text-slate-500">{d.kind.replace(/_/g, " ").toLowerCase()} · AED {(d.total / 100).toFixed(2)}</span></li>
            ))}
          </ul>
        )}
      </Card>
    </>
  );
}
