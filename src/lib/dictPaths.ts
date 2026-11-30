// Flattens a translation dictionary into dotted paths of its string leaves ("home.promises.0.1" → text).
// Shared by the Wording settings page and its save action (no "server-only": pure function).
export function dictLeaves(node: unknown, prefix = ""): Record<string, string> {
  const out: Record<string, string> = {};
  if (typeof node === "string") {
    out[prefix] = node;
  } else if (Array.isArray(node)) {
    node.forEach((x, i) => Object.assign(out, dictLeaves(x, prefix ? `${prefix}.${i}` : String(i))));
  } else if (node && typeof node === "object") {
    for (const [k, v] of Object.entries(node)) Object.assign(out, dictLeaves(v, prefix ? `${prefix}.${k}` : k));
  }
  return out;
}
