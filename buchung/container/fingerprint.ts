/** Shared TLS fingerprint helpers (Worker + container proxy tests). */
export function normalizeFingerprintSha256(input: string): string {
  return input
    .trim()
    .toUpperCase()
    .replace(/[^0-9A-F]/g, "");
}

export function fingerprintsEqual(a: string, b: string): boolean {
  return normalizeFingerprintSha256(a) === normalizeFingerprintSha256(b);
}