/**
 * RFC 6238 TOTP (and RFC 4226 HOTP) on node:crypto — no third-party OTP library.
 * - SHA-1, 30-second step, 6 digits, ±1 step tolerance (what every authenticator app uses).
 * - Secrets are stored encrypted (AES-256-GCM, key derived from AUTH_SECRET via HKDF).
 * - Recovery codes are stored as sha256 hashes and are single-use.
 * Pure module (no "server-only") so it can be unit-tested; only import it from server code.
 */
import { createCipheriv, createDecipheriv, createHash, createHmac, hkdfSync, randomBytes, timingSafeEqual } from "node:crypto";

const B32 = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";

export function base32Encode(buf: Buffer): string {
  let bits = 0, value = 0, out = "";
  for (const byte of buf) {
    value = (value << 8) | byte; bits += 8;
    while (bits >= 5) { out += B32[(value >>> (bits - 5)) & 31]; bits -= 5; }
  }
  if (bits > 0) out += B32[(value << (5 - bits)) & 31];
  return out;
}

export function base32Decode(s: string): Buffer {
  const clean = s.toUpperCase().replace(/[\s=-]/g, "");
  let bits = 0, value = 0;
  const out: number[] = [];
  for (const ch of clean) {
    const i = B32.indexOf(ch);
    if (i < 0) throw new Error("Invalid base32");
    value = (value << 5) | i; bits += 5;
    if (bits >= 8) { out.push((value >>> (bits - 8)) & 255); bits -= 8; }
  }
  return Buffer.from(out);
}

/** RFC 4226 HOTP. */
export function hotp(key: Buffer, counter: number, digits = 6): string {
  const msg = Buffer.alloc(8);
  msg.writeBigUInt64BE(BigInt(counter));
  const h = createHmac("sha1", key).update(msg).digest();
  const off = h[h.length - 1] & 0xf;
  const code = ((h[off] & 0x7f) << 24) | (h[off + 1] << 16) | (h[off + 2] << 8) | h[off + 3];
  return (code % 10 ** digits).toString().padStart(digits, "0");
}

export const STEP = 30;

/** TOTP code for a raw key at a unix time in seconds. */
export function totpAt(key: Buffer, unixSeconds: number, digits = 6): string {
  return hotp(key, Math.floor(unixSeconds / STEP), digits);
}

/** Verify a 6-digit code against a base32 secret with ±window steps. Constant-time compare. */
export function verifyTotp(secretB32: string, code: string, now = Date.now(), window = 1): boolean {
  const c = (code || "").replace(/\s/g, "");
  if (!/^\d{6}$/.test(c)) return false;
  let key: Buffer;
  try { key = base32Decode(secretB32); } catch { return false; }
  const t = Math.floor(now / 1000);
  let ok = false;
  for (let w = -window; w <= window; w++) {
    const expected = Buffer.from(totpAt(key, t + w * STEP));
    if (timingSafeEqual(expected, Buffer.from(c))) ok = true;
  }
  return ok;
}

export function generateSecret(): string {
  return base32Encode(randomBytes(20));
}

export function otpauthUri(secretB32: string, account: string, issuer: string): string {
  const label = encodeURIComponent(`${issuer}:${account}`);
  return `otpauth://totp/${label}?secret=${secretB32}&issuer=${encodeURIComponent(issuer)}&algorithm=SHA1&digits=6&period=30`;
}

// ---- Encryption at rest ----
function encKey(): Buffer {
  const master = process.env.AUTH_SECRET || "dev-secret-change-me-please-0123456789";
  return Buffer.from(hkdfSync("sha256", master, "totp-salt", "totp-secret-encryption", 32));
}

export function encryptSecret(plain: string): string {
  const iv = randomBytes(12);
  const c = createCipheriv("aes-256-gcm", encKey(), iv);
  const data = Buffer.concat([c.update(plain, "utf8"), c.final()]);
  return ["v1", iv.toString("base64"), c.getAuthTag().toString("base64"), data.toString("base64")].join(":");
}

export function decryptSecret(stored: string): string | null {
  try {
    const [v, iv, tag, data] = stored.split(":");
    if (v !== "v1") return null;
    const d = createDecipheriv("aes-256-gcm", encKey(), Buffer.from(iv, "base64"));
    d.setAuthTag(Buffer.from(tag, "base64"));
    return Buffer.concat([d.update(Buffer.from(data, "base64")), d.final()]).toString("utf8");
  } catch {
    return null;
  }
}

// ---- Recovery codes ----
const hashCode = (c: string) => createHash("sha256").update(c.toUpperCase().replace(/[^A-Z0-9]/g, "")).digest("hex");

/** Returns plain codes (show once) and the JSON string to store. */
export function generateRecoveryCodes(n = 10): { codes: string[]; stored: string } {
  const codes = Array.from({ length: n }, () => {
    const s = base32Encode(randomBytes(6)).slice(0, 10);
    return `${s.slice(0, 5)}-${s.slice(5)}`;
  });
  return { codes, stored: JSON.stringify(codes.map(hashCode)) };
}

/** If the code matches an unused recovery code, returns the updated stored JSON (code removed); else null. */
export function consumeRecoveryCode(stored: string | null, code: string): string | null {
  if (!stored || !code) return null;
  let list: string[] = [];
  try { list = JSON.parse(stored); } catch { return null; }
  const h = hashCode(code);
  const idx = list.findIndex((x) => x.length === h.length && timingSafeEqual(Buffer.from(x), Buffer.from(h)));
  if (idx < 0) return null;
  list.splice(idx, 1);
  return JSON.stringify(list);
}

export function recoveryCodesLeft(stored: string | null): number {
  try { return stored ? (JSON.parse(stored) as string[]).length : 0; } catch { return 0; }
}
