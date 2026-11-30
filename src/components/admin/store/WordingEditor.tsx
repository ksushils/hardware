"use client";
import { useMemo, useState } from "react";

type Row = { path: string; en: string; ar: string };
type Copy = Record<string, { en?: string; ar?: string }>;

/** Searchable list of every dictionary string with English/Arabic override boxes. */
export default function WordingEditor({ rows, initial }: { rows: Row[]; initial: Copy }) {
  const [copy, setCopy] = useState<Copy>(initial);
  const [q, setQ] = useState("");
  const [onlyChanged, setOnlyChanged] = useState(false);
  const set = (path: string, lang: "en" | "ar", v: string) => setCopy((c) => ({ ...c, [path]: { ...c[path], [lang]: v } }));
  const changed = (p: string) => !!(copy[p]?.en?.trim() || copy[p]?.ar?.trim());
  const shown = useMemo(() => {
    const n = q.trim().toLowerCase();
    return rows.filter((r) => (!onlyChanged || changed(r.path)) && (!n || r.path.toLowerCase().includes(n) || r.en.toLowerCase().includes(n) || r.ar.includes(q.trim()) || (copy[r.path]?.en ?? "").toLowerCase().includes(n)));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rows, q, onlyChanged, copy]);
  const groups = useMemo(() => {
    const g = new Map<string, Row[]>();
    for (const r of shown) {
      const k = r.path.split(".")[0];
      g.set(k, [...(g.get(k) ?? []), r]);
    }
    return [...g.entries()];
  }, [shown]);
  const count = rows.filter((r) => changed(r.path)).length;
  return (
    <div className="space-y-4">
      <input type="hidden" name="copy" value={JSON.stringify(copy)} />
      <div className="sticky top-14 z-10 flex flex-wrap items-center gap-3 rounded-xl border border-slate-200 bg-white p-3 shadow-sm">
        <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search text or key…" className="in-a max-w-sm flex-1" />
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={onlyChanged} onChange={(e) => setOnlyChanged(e.target.checked)} /> Only changed ({count})</label>
        <span className="text-xs text-slate-500">{shown.length} of {rows.length} texts</span>
      </div>
      {groups.map(([group, items]) => (
        <details key={group} open={!!q || onlyChanged} className="rounded-xl border border-slate-200 bg-white">
          <summary className="cursor-pointer px-4 py-3 font-semibold capitalize">{group} <span className="text-xs font-normal text-slate-500">({items.length})</span></summary>
          <div className="divide-y divide-slate-100 border-t border-slate-100">
            {items.map((r) => (
              <div key={r.path} className="grid gap-2 px-4 py-3 md:grid-cols-[180px_1fr_1fr]">
                <code className="break-all text-xs text-slate-500">{r.path}</code>
                <textarea rows={r.en.length > 80 ? 3 : 1} value={copy[r.path]?.en ?? ""} onChange={(e) => set(r.path, "en", e.target.value)} placeholder={r.en} aria-label={`${r.path} (English)`} className="in-a text-sm" />
                <textarea rows={r.ar.length > 80 ? 3 : 1} dir="rtl" value={copy[r.path]?.ar ?? ""} onChange={(e) => set(r.path, "ar", e.target.value)} placeholder={r.ar} aria-label={`${r.path} (Arabic)`} className="in-a text-sm" />
              </div>
            ))}
          </div>
        </details>
      ))}
      {!groups.length && <p className="text-sm text-slate-500">No texts match.</p>}
    </div>
  );
}
