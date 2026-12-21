import type { Env } from "./env.ts";

export type CfJwtVerifyResult =
  | { ok: true; email: string; payload: Record<string, unknown> }
  | { ok: false; reason: string };

type Jwk = JsonWebKey & { kid?: string };
type Jwks = { keys: Jwk[] };

let jwksCache: { fetchedAt: number; jwks: Jwks } | null = null;
const JWKS_TTL_MS = 5 * 60 * 1000;

function decodePart(b64url: string): Uint8Array {
  const pad = b64url.length % 4 === 0 ? "" : "=".repeat(4 - (b64url.length % 4));
  const b64 = b64url.replace(/-/g, "+").replace(/_/g, "/") + pad;
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

function parseJwt(token: string): {
  header: Record<string, unknown>;
  payload: Record<string, unknown>;
  signingInput: string;
  signature: Uint8Array;
} | null {
  const parts = token.split(".");
  if (parts.length !== 3) return null;
  try {
    const headerJson = new TextDecoder().decode(decodePart(parts[0]!));
    const payloadJson = new TextDecoder().decode(decodePart(parts[1]!));
    return {
      header: JSON.parse(headerJson) as Record<string, unknown>,
      payload: JSON.parse(payloadJson) as Record<string, unknown>,
      signingInput: `${parts[0]}.${parts[1]}`,
      signature: decodePart(parts[2]!),
    };
  } catch {
    return null;
  }
}

async function loadJwks(env: Env): Promise<Jwks> {
  if (env.CF_ACCESS_JWKS_JSON) {
    return JSON.parse(env.CF_ACCESS_JWKS_JSON) as Jwks;
  }
  const team = env.CF_ACCESS_TEAM_DOMAIN?.trim();
  if (!team) throw new Error("CF_ACCESS_TEAM_DOMAIN fehlt");
  const now = Date.now();
  if (jwksCache && now - jwksCache.fetchedAt < JWKS_TTL_MS) {
    return jwksCache.jwks;
  }
  const res = await fetch(`https://${team}/cdn-cgi/access/certs`);
  if (!res.ok) throw new Error(`JWKS fetch ${res.status}`);
  const jwks = (await res.json()) as Jwks;
  jwksCache = { fetchedAt: now, jwks };
  return jwks;
}

/** Test-Helfer: JWKS-Cache leeren */
export function clearJwksCacheForTests(): void {
  jwksCache = null;
}

async function importRsaKey(jwk: Jwk): Promise<CryptoKey> {
  return crypto.subtle.importKey(
    "jwk",
    jwk,
    { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" },
    false,
    ["verify"],
  );
}

export async function verifyCfAccessJwt(env: Env, token: string): Promise<CfJwtVerifyResult> {
  const team = env.CF_ACCESS_TEAM_DOMAIN?.trim();
  const aud = env.CF_ACCESS_AUD?.trim();
  if (!team || !aud) {
    return { ok: false, reason: "cf_access_not_configured" };
  }

  const parsed = parseJwt(token);
  if (!parsed) return { ok: false, reason: "malformed_jwt" };

  const kid = parsed.header.kid as string | undefined;
  let jwks: Jwks;
  try {
    jwks = await loadJwks(env);
  } catch {
    return { ok: false, reason: "jwks_unavailable" };
  }

  const candidates = jwks.keys.filter((k) => !kid || k.kid === kid);
  if (!candidates.length) return { ok: false, reason: "unknown_kid" };

  let verified = false;
  for (const jwk of candidates) {
    try {
      const key = await importRsaKey(jwk);
      verified = await crypto.subtle.verify(
        "RSASSA-PKCS1-v1_5",
        key,
        parsed.signature,
        new TextEncoder().encode(parsed.signingInput),
      );
      if (verified) break;
    } catch {
      /* nächster Key */
    }
  }
  if (!verified) return { ok: false, reason: "invalid_signature" };

  const iss = parsed.payload.iss;
  const expectedIss = `https://${team}`;
  if (iss !== expectedIss) return { ok: false, reason: "invalid_iss" };

  const audClaim = parsed.payload.aud;
  const audOk =
    audClaim === aud ||
    (Array.isArray(audClaim) && audClaim.includes(aud));
  if (!audOk) return { ok: false, reason: "invalid_aud" };

  const exp = parsed.payload.exp;
  const now = Math.floor(Date.now() / 1000);
  if (typeof exp !== "number" || exp < now) return { ok: false, reason: "expired" };

  const email =
    (parsed.payload.email as string | undefined) ??
    (parsed.payload.sub as string | undefined);
  if (!email || !email.includes("@")) {
    return { ok: false, reason: "missing_email" };
  }

  return { ok: true, email: email.toLowerCase(), payload: parsed.payload };
}

export function extractCfAccessJwt(request: Request): string | null {
  return request.headers.get("Cf-Access-Jwt-Assertion");
}

export function emailFromCfAccessHeader(request: Request): string | null {
  const email = request.headers.get("Cf-Access-Authenticated-User-Email");
  return email ? email.toLowerCase() : null;
}