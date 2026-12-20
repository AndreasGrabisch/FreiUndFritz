function hexToBytes(hex: string): Uint8Array {
  const clean = hex.replace(/[^0-9a-fA-F]/g, "");
  if (clean.length % 2 !== 0) throw new Error("Ungültiger Hex-Schlüssel");
  const out = new Uint8Array(clean.length / 2);
  for (let i = 0; i < out.length; i++) {
    out[i] = parseInt(clean.slice(i * 2, i * 2 + 2), 16);
  }
  return out;
}

export async function importPinKey(pinEncryptionKey: string): Promise<CryptoKey> {
  let raw: Uint8Array;
  const trimmed = pinEncryptionKey.trim();
  if (/^[0-9a-fA-F]{64}$/.test(trimmed)) {
    raw = hexToBytes(trimmed);
  } else {
    raw = Uint8Array.from(atob(trimmed), (c) => c.charCodeAt(0));
  }
  if (raw.length !== 32) {
    throw new Error("PIN_ENCRYPTION_KEY muss 32 Bytes sein (64 Hex-Zeichen).");
  }
  return crypto.subtle.importKey("raw", raw.buffer as ArrayBuffer, "AES-GCM", false, [
    "encrypt",
    "decrypt",
  ]);
}

export async function encryptPin(key: CryptoKey, pin: string): Promise<string> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv: iv.buffer as ArrayBuffer },
    key,
    new TextEncoder().encode(pin),
  );
  const combined = new Uint8Array(iv.length + ct.byteLength);
  combined.set(iv, 0);
  combined.set(new Uint8Array(ct), iv.length);
  return btoa(String.fromCharCode(...combined));
}

export async function decryptPin(key: CryptoKey, ciphertextB64: string): Promise<string> {
  const combined = Uint8Array.from(atob(ciphertextB64), (c) => c.charCodeAt(0));
  if (combined.length < 13) throw new Error("Ungültiger PIN-Speicher");
  const iv = combined.slice(0, 12);
  const data = combined.slice(12);
  const plain = await crypto.subtle.decrypt(
    { name: "AES-GCM", iv: iv.buffer as ArrayBuffer },
    key,
    data.buffer as ArrayBuffer,
  );
  return new TextDecoder().decode(plain);
}

export function normalizeFingerprintSha256(input: string): string {
  return input
    .trim()
    .toUpperCase()
    .replace(/[^0-9A-F]/g, "");
}

export function fingerprintsEqual(a: string, b: string): boolean {
  return normalizeFingerprintSha256(a) === normalizeFingerprintSha256(b);
}