import { NextResponse } from "next/server";
import ExcelJS from "exceljs";
import { getUser } from "@/lib/auth";
import { hasPermission, isStaff } from "@/lib/permissions";
import { batchTransferRows, markBatchExported, TRANSFER_HEADERS, transferCsv } from "@/lib/payouts";
import { logActivity } from "@/lib/activity";

export const dynamic = "force-dynamic";

export async function GET(req: Request, { params }: { params: Promise<{ batchId: string }> }) {
  const user = await getUser();
  if (!user || !isStaff(user) || !hasPermission(user, "sellers")) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const { batchId } = await params;
  try {
    await markBatchExported(batchId);
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "Cannot export" }, { status: 400 });
  }
  const { batch, rows } = await batchTransferRows(batchId);
  await logActivity(user, "exported", "payout_batch", `Downloaded bank file for ${batch.number}`, batchId);
  const format = new URL(req.url).searchParams.get("format") === "xlsx" ? "xlsx" : "csv";
  const headers = { "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" };
  if (format === "csv") {
    return new NextResponse(transferCsv(rows), { headers: { ...headers, "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="${batch.number}.csv"` } });
  }
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet(batch.number);
  ws.addRow(TRANSFER_HEADERS).font = { bold: true };
  for (const r of rows) ws.addRow([r.beneficiary, r.iban, r.bank, r.amount, "AED", r.reference, r.shop, r.email, r.payoutIds.join(" ")]);
  ws.getColumn(4).numFmt = "#,##0.00";
  ws.columns.forEach((c) => { c.width = 22; });
  ws.addRow([]);
  ws.addRow(["Total", "", "", rows.reduce((a, r) => a + r.amount, 0), "AED"]).font = { bold: true };
  const buf = Buffer.from(await wb.xlsx.writeBuffer());
  return new NextResponse(buf, { headers: { ...headers, "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "Content-Disposition": `attachment; filename="${batch.number}.xlsx"` } });
}
