// Generates simple neutral SVG illustrations for the "general" starter pack (public/img/general).
import { writeFileSync, mkdirSync } from "node:fs";
mkdirSync("public/img/general", { recursive: true });
const wrap = (a, b, body) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 400"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${a}"/><stop offset="1" stop-color="${b}"/></linearGradient></defs><rect width="400" height="400" rx="32" fill="url(#g)"/>${body}</svg>`;
const imgs = {
  mug: wrap("#e0f2fe", "#bae6fd", `<rect x="120" y="130" width="140" height="160" rx="18" fill="#1e3a8a"/><path d="M260 170 h30 a30 30 0 0 1 0 60 h-30" stroke="#1e3a8a" stroke-width="18" fill="none"/><path d="M150 100 q10 -20 0 -40 M190 100 q10 -20 0 -40 M230 100 q10 -20 0 -40" stroke="#64748b" stroke-width="6" fill="none"/>`),
  lamp: wrap("#fef3c7", "#fde68a", `<path d="M140 110 h120 l40 110 h-200 z" fill="#92400e"/><rect x="190" y="220" width="20" height="90" fill="#78350f"/><rect x="140" y="305" width="120" height="20" rx="8" fill="#78350f"/>`),
  tshirt: wrap("#fce7f3", "#fbcfe8", `<path d="M140 90 l-70 40 30 60 40 -20 v150 h120 v-150 l40 20 30 -60 -70 -40 q-30 30 -60 0 z" fill="#be185d"/>`),
  sneaker: wrap("#ede9fe", "#ddd6fe", `<path d="M70 250 q10 -90 80 -100 q30 40 80 40 q70 0 100 40 v40 h-260 z" fill="#4c1d95"/><rect x="70" y="285" width="260" height="20" rx="8" fill="#f5f3ff"/>`),
  bottle: wrap("#dcfce7", "#bbf7d0", `<rect x="170" y="70" width="60" height="40" rx="8" fill="#166534"/><rect x="140" y="110" width="120" height="220" rx="30" fill="#15803d"/><rect x="160" y="170" width="80" height="60" rx="8" fill="#dcfce7"/>`),
  ball: wrap("#ffedd5", "#fed7aa", `<circle cx="200" cy="200" r="110" fill="#c2410c"/><path d="M90 200 h220 M200 90 v220 M125 120 q75 80 0 160 M275 120 q-75 80 0 160" stroke="#7c2d12" stroke-width="6" fill="none"/>`),
};
for (const [k, v] of Object.entries(imgs)) writeFileSync(`public/img/general/${k}.svg`, v);
console.log("generated", Object.keys(imgs).length, "general pack images");
