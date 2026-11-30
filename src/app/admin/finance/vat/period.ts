/** Parses ?from=YYYY-MM-DD&to=YYYY-MM-DD (inclusive, UAE days) into [start, end); defaults to last calendar quarter. */
export function vatPeriod(sp: { from?: string; to?: string }) {
  const ok = (s?: string) => !!s && /^\d{4}-\d{2}-\d{2}$/.test(s);
  const uaeMidnight = (ymd: string) => new Date(new Date(`${ymd}T00:00:00Z`).getTime() - 4 * 3600_000);
  let from = sp.from, to = sp.to;
  if (!ok(from) || !ok(to)) {
    const now = new Date(Date.now() + 4 * 3600_000);
    const q = Math.floor(now.getUTCMonth() / 3);
    const start = new Date(Date.UTC(now.getUTCFullYear(), (q - 1) * 3, 1));
    const end = new Date(Date.UTC(now.getUTCFullYear(), q * 3, 0));
    from = start.toISOString().slice(0, 10);
    to = end.toISOString().slice(0, 10);
  }
  return { from: from!, to: to!, start: uaeMidnight(from!), end: new Date(uaeMidnight(to!).getTime() + 86400_000) };
}
