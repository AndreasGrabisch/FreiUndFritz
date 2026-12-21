const TEAM = "test.cloudflareaccess.com";
const AUD = "test-audience-12345";

export type TestJwtKit = {
  jwksJson: string;
  teamDomain: string;
  aud: string;
  sign: (claims: Record<string, unknown>) => Promise<string>;
};

function b64url(data: Uint8Array | string): string {
  const bytes =
    typeof data === "string" ? new TextEncoder().encode(data) : data;
  return btoa(String.fromCharCode(...bytes))
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
}

export async function createTestJwtKit(): Promise<TestJwtKit> {
  const keyPair = await crypto.subtle.generateKey(
    {
      name: "RSASSA-PKCS1-v1_5",
      modulusLength: 2048,
      publicExponent: new Uint8Array([1, 0, 1]),
      hash: "SHA-256",
    },
    true,
    ["sign", "verify"],
  );
  const pair = keyPair as CryptoKeyPair;
  const publicJwk = (await crypto.subtle.exportKey("jwk", pair.publicKey)) as JsonWebKey & {
    kid?: string;
    alg?: string;
  };
  publicJwk.kid = "test-kid";
  publicJwk.alg = "RS256";
  const jwksJson = JSON.stringify({ keys: [publicJwk] });

  async function sign(claims: Record<string, unknown>): Promise<string> {
    const header = b64url(JSON.stringify({ alg: "RS256", kid: "test-kid" }));
    const now = Math.floor(Date.now() / 1000);
    const payload = b64url(
      JSON.stringify({
        iss: `https://${TEAM}`,
        aud: AUD,
        exp: now + 3600,
        email: "admin-a@example.invalid",
        ...claims,
      }),
    );
    const signingInput = `${header}.${payload}`;
    const sig = await crypto.subtle.sign(
      "RSASSA-PKCS1-v1_5",
      pair.privateKey,
      new TextEncoder().encode(signingInput),
    );
    return `${signingInput}.${b64url(new Uint8Array(sig))}`;
  }

  return { jwksJson, teamDomain: TEAM, aud: AUD, sign };
}