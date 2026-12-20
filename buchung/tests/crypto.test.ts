import { describe, expect, it } from "vitest";
import {
  encryptPin,
  decryptPin,
  importPinKey,
  fingerprintsEqual,
  normalizeFingerprintSha256,
} from "../src/crypto.ts";

const KEY_HEX =
  "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef";

describe("AES-GCM PIN", () => {
  it("round-trips PIN encryption", async () => {
    const key = await importPinKey(KEY_HEX);
    const cipher = await encryptPin(key, "48291");
    expect(cipher).not.toContain("48291");
    const plain = await decryptPin(key, cipher);
    expect(plain).toBe("48291");
  });
});

describe("TLS fingerprint normalization", () => {
  it("ignores separators and case", () => {
    const a = "1f:6b:3a:11:ba:57:39:df:85:4c:96:20:c5:3d:36:dd:94:16:df:f3:67:98:0d:09:3c:4f:ef:90:08:32:17:97";
    const b = "1F6B3A11BA5739DF854C9620C53D36DD9416DFF367980D093C4FEF9008321797";
    expect(fingerprintsEqual(a, b)).toBe(true);
    expect(normalizeFingerprintSha256(a)).toHaveLength(64);
  });
});