"use client";
import { useState } from "react";

const hexOk = (v: string) => /^#[0-9a-f]{6}$/i.test(v);

/** Brand colour pickers with a live preview of the storefront's main elements. */
export default function BrandColors({ initial }: { initial: { primary: string; ink: string; accent: string } }) {
  const [c, setC] = useState(initial);
  const field = (key: keyof typeof c, label: string, help: string) => (
    <label className="block">
      <span className="mb-1 block text-sm font-medium text-slate-700">{label}</span>
      <span className="flex items-center gap-2">
        <input type="color" value={hexOk(c[key]) ? c[key] : "#000000"} onChange={(e) => setC({ ...c, [key]: e.target.value })} className="h-9 w-12 cursor-pointer rounded border border-slate-300" aria-label={label} />
        <input name={`brand_${key}`} value={c[key]} onChange={(e) => setC({ ...c, [key]: e.target.value })} className="in-a w-28 font-mono text-xs" />
      </span>
      <span className="mt-1 block text-xs text-slate-500">{help}</span>
    </label>
  );
  return (
    <div className="grid gap-4 md:grid-cols-[1fr_260px]">
      <div className="grid gap-4 sm:grid-cols-3">
        {field("primary", "Primary", "Buttons, links, highlights")}
        {field("ink", "Dark", "Top bar, footer, hero")}
        {field("accent", "Accent", "Sale and discount badges")}
      </div>
      <div className="overflow-hidden rounded-xl border border-slate-200 text-xs" aria-label="Preview">
        <div className="px-3 py-2 text-white" style={{ background: c.ink }}>Announcement bar</div>
        <div className="space-y-2 bg-white p-3">
          <span className="inline-block rounded-full px-2 py-0.5 font-bold text-white" style={{ background: c.accent }}>-20%</span>
          <button type="button" className="block w-full rounded-lg py-2 font-semibold text-white" style={{ background: c.primary }}>Add to cart</button>
          <span className="font-semibold" style={{ color: c.primary }}>Link text</span>
        </div>
      </div>
    </div>
  );
}
