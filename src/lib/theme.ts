// Turns the three brand colours from Settings into CSS variables consumed by tailwind.config.ts.
// Shared code, no "server-only": pure functions.

type RGB = [number, number, number];
function hex(h: string): RGB {
  const m = /^#?([0-9a-f]{6})$/i.exec(h.trim());
  if (!m) return [21, 128, 61];
  const n = parseInt(m[1], 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
const mix = (a: RGB, b: RGB, t: number): RGB => a.map((x, i) => Math.round(x + (b[i] - x) * t)) as RGB;
const W: RGB = [255, 255, 255], K: RGB = [0, 0, 0];
const v = (c: RGB) => c.join(" ");

export function themeCss(brand: { primary: string; ink: string; accent: string }) {
  const p = hex(brand.primary), ink = hex(brand.ink), acc = hex(brand.accent);
  const vars: Record<string, RGB> = {
    "brand-50": mix(p, W, 0.92), "brand-100": mix(p, W, 0.82), "brand-500": mix(p, W, 0.15), "brand-600": p, "brand-700": mix(p, K, 0.2),
    "ink-900": ink, "ink-800": mix(ink, W, 0.05), "ink-700": mix(ink, W, 0.14), accent: acc,
  };
  return `:root{${Object.entries(vars).map(([k, c]) => `--${k}:${v(c)}`).join(";")}}`;
}
