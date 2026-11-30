import { describe, expect, it } from "vitest";
import { base32Decode, base32Encode, consumeRecoveryCode, decryptSecret, encryptSecret, generateRecoveryCodes, generateSecret, hotp, otpauthUri, recoveryCodesLeft, totpAt, verifyTotp } from "@/lib/totp";

describe("TOTP (RFC 6238 / RFC 4226)", () => {
  const key = Buffer.from("12345678901234567890"); // RFC test secret (SHA-1)

  it("matches the RFC 6238 SHA-1 test vectors", () => {
    expect(totpAt(key, 59, 8)).toBe("94287082");
    expect(totpAt(key, 1111111109, 8)).toBe("07081804");
    expect(totpAt(key, 1234567890, 8)).toBe("89005924");
    expect(totpAt(key, 2000000000, 8)).toBe("69279037");
  });

  it("matches RFC 4226 HOTP vectors", () => {
    expect(["755224", "287082", "359152"].map((c, i) => hotp(key, i) === c)).toEqual([true, true, true]);
  });

  it("round-trips base32", () => {
    expect(base32Encode(key)).toBe("GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ");
    expect(base32Decode("gezd gnbv gy3t qojq gezd gnbv gy3t qojq").equals(key)).toBe(true);
    const s = generateSecret();
    expect(s).toMatch(/^[A-Z2-7]{32}$/);
  });

  it("verifies codes within ±1 step only", () => {
    const secret = base32Encode(key);
    const t = 1_700_000_000_000;
    const code = totpAt(key, t / 1000);
    expect(verifyTotp(secret, code, t)).toBe(true);
    expect(verifyTotp(secret, code, t + 30_000)).toBe(true); // previous step still accepted
    expect(verifyTotp(secret, code, t - 30_000)).toBe(true);
    expect(verifyTotp(secret, code, t + 90_000)).toBe(false);
    expect(verifyTotp(secret, "12345", t)).toBe(false);
    expect(verifyTotp(secret, "abcdef", t)).toBe(false);
    expect(verifyTotp("not base32!", code, t)).toBe(false);
  });

  it("encrypts secrets at rest and detects tampering", () => {
    const s = generateSecret();
    const enc = encryptSecret(s);
    expect(enc).not.toContain(s);
    expect(decryptSecret(enc)).toBe(s);
    const parts = enc.split(":");
    parts[3] = Buffer.from("tampered").toString("base64");
    expect(decryptSecret(parts.join(":"))).toBeNull();
    expect(decryptSecret("garbage")).toBeNull();
  });

  it("recovery codes are hashed and single-use", () => {
    const { codes, stored } = generateRecoveryCodes(10);
    expect(codes).toHaveLength(10);
    expect(stored).not.toContain(codes[0]);
    expect(recoveryCodesLeft(stored)).toBe(10);
    const after = consumeRecoveryCode(stored, codes[3].toLowerCase()); // case/format-insensitive
    expect(after).not.toBeNull();
    expect(recoveryCodesLeft(after)).toBe(9);
    expect(consumeRecoveryCode(after, codes[3])).toBeNull(); // used up
    expect(consumeRecoveryCode(stored, "AAAAA-BBBBB")).toBeNull();
  });

  it("builds an otpauth URI", () => {
    expect(otpauthUri("ABC", "a@b.c", "My Shop")).toBe("otpauth://totp/My%20Shop%3Aa%40b.c?secret=ABC&issuer=My%20Shop&algorithm=SHA1&digits=6&period=30");
  });
});
