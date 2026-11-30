"use client";
import { useFormAction } from "@/hooks/useFormAction";
import { updateMyVatProfile } from "@/app/actions/sellerVat";

export default function SellerVatForm({ v }: { v: { vatRegistered: boolean; trn: string; resident: boolean; trnVerified: boolean } }) {
  const { state, pending, formProps } = useFormAction(updateMyVatProfile);
  return (
    <form {...formProps} className="mt-5 rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
      <h2 className="mb-1 text-sm font-semibold">VAT details</h2>
      <p className="mb-3 text-xs text-slate-500">Printed on the invoices we issue to your customers on your behalf. If you&apos;re registered, your invoices are tax invoices showing your TRN and 5% VAT.</p>
      <div className="grid gap-3 md:grid-cols-3">
        <label><span className="label">Registered for UAE VAT?</span>
          <select name="vatRegistered" defaultValue={v.vatRegistered ? "yes" : "no"} className="in-a"><option value="no">Not registered</option><option value="yes">Registered</option></select>
        </label>
        <label><span className="label">TRN (15 digits) {v.trn && (v.trnVerified ? <span className="text-emerald-700">· verified</span> : <span className="text-amber-700">· awaiting verification</span>)}</span>
          <input name="trn" defaultValue={v.trn} inputMode="numeric" maxLength={15} className="in-a" />
        </label>
        <label><span className="label">Business location</span>
          <select name="resident" defaultValue={v.resident ? "yes" : "no"} className="in-a"><option value="yes">UAE-based</option><option value="no">Outside the UAE</option></select>
        </label>
      </div>
      <p className="mt-2 text-xs text-slate-500">Changing your TRN sends it back for verification.</p>
      <div className="mt-3 flex items-center gap-3">
        <button disabled={pending} className="btn-a-primary">{pending ? "Saving…" : "Save VAT details"}</button>
        {state?.error && <span className="text-sm text-red-600">{state.error}</span>}
        {state?.ok && <span className="text-sm text-emerald-700">{state.ok}</span>}
      </div>
    </form>
  );
}
