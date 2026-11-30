"use client";
import { useState } from "react";

/** Ordered pick-list of categories shown as product rows on the homepage. */
export default function CategorySections({ categories, initial }: { categories: { slug: string; name: string }[]; initial: string[] }) {
  const [sel, setSel] = useState(initial.filter((s) => categories.some((c) => c.slug === s)));
  const move = (i: number, d: number) => {
    const n = [...sel];
    const j = i + d;
    if (j < 0 || j >= n.length) return;
    [n[i], n[j]] = [n[j], n[i]];
    setSel(n);
  };
  const name = (slug: string) => categories.find((c) => c.slug === slug)?.name ?? slug;
  return (
    <div className="grid gap-4 md:grid-cols-2">
      <input type="hidden" name="categorySections" value={JSON.stringify(sel)} />
      <div>
        <p className="mb-1 text-sm font-medium text-slate-700">Categories</p>
        <div className="max-h-64 space-y-1 overflow-y-auto rounded-lg border border-slate-200 p-2">
          {categories.map((c) => (
            <label key={c.slug} className="flex items-center gap-2 text-sm">
              <input type="checkbox" checked={sel.includes(c.slug)} onChange={(e) => setSel(e.target.checked ? [...sel, c.slug] : sel.filter((x) => x !== c.slug))} />
              {c.name}
            </label>
          ))}
          {!categories.length && <p className="text-xs text-slate-500">No categories yet.</p>}
        </div>
      </div>
      <div>
        <p className="mb-1 text-sm font-medium text-slate-700">Homepage order</p>
        <ol className="space-y-1">
          {sel.map((slug, i) => (
            <li key={slug} className="flex items-center justify-between rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-sm">
              <span>{i + 1}. {name(slug)}</span>
              <span className="flex gap-1">
                <button type="button" onClick={() => move(i, -1)} className="btn-a px-2 py-0.5" aria-label="Move up">↑</button>
                <button type="button" onClick={() => move(i, 1)} className="btn-a px-2 py-0.5" aria-label="Move down">↓</button>
              </span>
            </li>
          ))}
          {!sel.length && <li className="text-xs text-slate-500">None selected: the homepage shows no category rows.</li>}
        </ol>
      </div>
    </div>
  );
}
