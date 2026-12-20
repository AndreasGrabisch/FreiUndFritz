import type { Env } from "./env.ts";
import { cfAccessAllowed } from "./env.ts";

export const SESSION_COOKIE = "ff_buchung_session";
const SESSION_DAYS = 14;

export type AdminIdentity = { email: string; source: "cf-access" | "password" };

function timingSafeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

async function hmacSign(secret: string, data: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const sig = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(data));
  return btoa(String.fromCharCode(...new Uint8Array(sig)))
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
}

async function hmacVerify(secret: string, data: string, sigUrl: string): Promise<boolean> {
  const expected = await hmacSign(secret, data);
  return timingSafeEqual(expected, sigUrl);
}

export async function createSessionCookie(env: Env, email: string): Promise<string> {
  const exp = Math.floor(Date.now() / 1000) + SESSION_DAYS * 86400;
  const payload = JSON.stringify({ sub: email, exp, v: 1 });
  const payloadB64 = btoa(payload)
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
  const secret = env.SESSION_SECRET || env.ADMIN_PASSWORD;
  const sig = await hmacSign(secret, payloadB64);
  const value = `${payloadB64}.${sig}`;
  return `${SESSION_COOKIE}=${value}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${SESSION_DAYS * 86400}`;
}

export async function verifySessionCookie(
  env: Env,
  cookieHeader: string | null,
): Promise<AdminIdentity | null> {
  if (!cookieHeader) return null;
  const match = cookieHeader.match(new RegExp(`${SESSION_COOKIE}=([^;]+)`));
  if (!match?.[1]) return null;
  const [payloadB64, sig] = match[1].split(".");
  if (!payloadB64 || !sig) return null;
  const secret = env.SESSION_SECRET || env.ADMIN_PASSWORD;
  if (!(await hmacVerify(secret, payloadB64, sig))) return null;

  const payloadJson = atob(payloadB64.replace(/-/g, "+").replace(/_/g, "/"));
  const payload = JSON.parse(payloadJson) as { sub?: string; exp?: number };
  if (!payload.sub || !payload.exp || payload.exp < Math.floor(Date.now() / 1000)) {
    return null;
  }
  return { email: payload.sub, source: "password" };
}

export function identityFromCfAccess(request: Request, env: Env): AdminIdentity | null {
  if (!cfAccessAllowed(env)) return null;
  const email = request.headers.get("Cf-Access-Authenticated-User-Email");
  if (!email) return null;
  return { email, source: "cf-access" };
}

export async function requireAdmin(
  request: Request,
  env: Env,
): Promise<AdminIdentity | Response> {
  const cf = identityFromCfAccess(request, env);
  if (cf) return cf;
  const session = await verifySessionCookie(env, request.headers.get("Cookie"));
  if (session) return session;
  const url = new URL(request.url);
  return Response.redirect(`${url.origin}/login?next=${encodeURIComponent(url.pathname)}`, 302);
}

export function clearSessionCookie(): string {
  return `${SESSION_COOKIE}=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0`;
}

export async function verifyAdminPassword(env: Env, password: string): Promise<boolean> {
  const expected = env.ADMIN_PASSWORD ?? "";
  if (!expected) return false;
  return timingSafeEqual(password, expected);
}