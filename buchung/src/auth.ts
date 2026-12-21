import type { Env } from "./env.ts";
import {
  cfAccessConfigured,
  passwordLoginEnabled,
  sessionSigningSecret,
} from "./env.ts";
import {
  verifyCfAccessJwt,
  extractCfAccessJwt,
  emailFromCfAccessHeader,
} from "./cf-access-jwt.ts";
import type { AdminUser } from "./admin-users.ts";
import {
  activateInvitedAdmin,
  ensureBootstrapSuperAdmin,
  getAdminByEmail,
} from "./admin-users.ts";
import type { RequestContext } from "./request-context.ts";
import {
  appendAuditLog,
  AuditWriteError,
  countRecentDeniedByIp,
} from "./audit.ts";
import { sendSecurityAlert } from "./alerts.ts";

export const SESSION_COOKIE = "ff_buchung_session";
const SESSION_DAYS = 14;

export type AuthSource = "cf-access" | "password" | "session";

export type AdminSession = {
  user: AdminUser;
  source: AuthSource;
  email: string;
};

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
  const payload = JSON.stringify({ sub: email.toLowerCase(), exp, v: 2 });
  const payloadB64 = btoa(payload)
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
  const secret = sessionSigningSecret(env);
  const sig = await hmacSign(secret, payloadB64);
  const value = `${payloadB64}.${sig}`;
  return `${SESSION_COOKIE}=${value}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${SESSION_DAYS * 86400}`;
}

export async function verifySessionCookie(
  env: Env,
  cookieHeader: string | null,
): Promise<{ email: string } | null> {
  if (!cookieHeader) return null;
  const match = cookieHeader.match(new RegExp(`${SESSION_COOKIE}=([^;]+)`));
  if (!match?.[1]) return null;
  const [payloadB64, sig] = match[1].split(".");
  if (!payloadB64 || !sig) return null;
  let secret: string;
  try {
    secret = sessionSigningSecret(env);
  } catch {
    return null;
  }
  if (!(await hmacVerify(secret, payloadB64, sig))) return null;

  const payloadJson = atob(payloadB64.replace(/-/g, "+").replace(/_/g, "/"));
  const payload = JSON.parse(payloadJson) as { sub?: string; exp?: number };
  if (!payload.sub || !payload.exp || payload.exp < Math.floor(Date.now() / 1000)) {
    return null;
  }
  return { email: payload.sub.toLowerCase() };
}

export function clearSessionCookie(): string {
  return `${SESSION_COOKIE}=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0`;
}

export async function verifyAdminPassword(env: Env, password: string): Promise<boolean> {
  if (!passwordLoginEnabled(env)) return false;
  const expected = env.ADMIN_PASSWORD ?? "";
  if (!expected) return false;
  return timingSafeEqual(password, expected);
}

async function logLoginDenied(
  env: Env,
  email: string,
  reason: string,
  ctx: RequestContext,
): Promise<void> {
  try {
    await appendAuditLog(env, {
      actorAdminId: null,
      actorEmail: email || "unknown",
      action: "auth.login.denied",
      result: "denied",
      metadata: { reason },
      request: ctx,
    });
  } catch {
    /* best effort */
  }
  if (ctx.ipHash) {
    const count = await countRecentDeniedByIp(env.DB, ctx.ipHash);
    if (count >= 5) {
      await sendSecurityAlert(
        env,
        "auth.login.denied_burst",
        "[Buchung] Verdächtige Login-Versuche",
        `Mindestens ${count} fehlgeschlagene Logins in 15 Min (ip_hash=${ctx.ipHash.slice(0, 12)}…).`,
      );
    }
  }
}

async function resolveAdminRecord(
  env: Env,
  email: string,
): Promise<AdminUser | null> {
  await ensureBootstrapSuperAdmin(env);
  let admin = await getAdminByEmail(env.DB, email);
  if (!admin) return null;
  if (admin.status === "invited") {
    admin = await activateInvitedAdmin(env.DB, admin.id);
  }
  return admin;
}

export type AuthenticateResult =
  | { ok: true; session: AdminSession; setSessionCookie?: string }
  | { ok: false; reason: string };

/**
 * Authentifiziert Request (CF JWT → Session → optional Passwort-Pfad nur indirekt über Cookie).
 * Bei frischem CF-JWT: Session-Cookie erzeugen nach auth.login.ok (fail-closed).
 */
export async function authenticateAdmin(
  request: Request,
  env: Env,
  requestCtx: RequestContext,
): Promise<AuthenticateResult> {
  const cookie = request.headers.get("Cookie");
  const sessionEmail = (await verifySessionCookie(env, cookie))?.email;

  if (cfAccessConfigured(env)) {
    const jwt = extractCfAccessJwt(request);
    if (jwt) {
      const verified = await verifyCfAccessJwt(env, jwt);
      if (!verified.ok) {
        await logLoginDenied(env, emailFromCfAccessHeader(request) ?? "unknown", verified.reason, requestCtx);
        return { ok: false, reason: verified.reason };
      }
      const admin = await resolveAdminRecord(env, verified.email);
      if (!admin) {
        await logLoginDenied(env, verified.email, "not_in_admin_users", requestCtx);
        return { ok: false, reason: "not_authorized" };
      }
      if (admin.status === "disabled") {
        await logLoginDenied(env, verified.email, "disabled", requestCtx);
        return { ok: false, reason: "disabled" };
      }

      let setSessionCookie: string | undefined;
      if (sessionEmail !== verified.email) {
        await appendAuditLog(env, {
          actorAdminId: admin.id,
          actorEmail: admin.email,
          action: "auth.login.ok",
          targetType: "session",
          result: "ok",
          metadata: { source: "cf-access" },
          request: requestCtx,
        });
        setSessionCookie = await createSessionCookie(env, admin.email);
      }

      return {
        ok: true,
        session: { user: admin, source: "cf-access", email: admin.email },
        setSessionCookie,
      };
    }
  }

  if (sessionEmail) {
    const admin = await resolveAdminRecord(env, sessionEmail);
    if (!admin || admin.status === "disabled") {
      return { ok: false, reason: "disabled" };
    }
    return {
      ok: true,
      session: { user: admin, source: "session", email: admin.email },
    };
  }

  return { ok: false, reason: "unauthenticated" };
}

/** Nach Passwort-Login: Admin-Datensatz + Session + audit (fail-closed). */
export async function establishPasswordSession(
  env: Env,
  email: string,
  requestCtx: RequestContext,
): Promise<{ cookie: string; session: AdminSession }> {
  const admin = await resolveAdminRecord(env, email.toLowerCase());
  if (!admin || admin.status === "disabled") {
    throw new AuditWriteError("not_authorized");
  }
  await appendAuditLog(env, {
    actorAdminId: admin.id,
    actorEmail: admin.email,
    action: "auth.login.ok",
    targetType: "session",
    result: "ok",
    metadata: { source: "password" },
    request: requestCtx,
  });
  const cookie = await createSessionCookie(env, admin.email);
  return {
    cookie,
    session: { user: admin, source: "password", email: admin.email },
  };
}

export async function requireAdmin(
  request: Request,
  env: Env,
  requestCtx: RequestContext,
): Promise<AdminSession | Response> {
  const auth = await authenticateAdmin(request, env, requestCtx);
  if (!auth.ok) {
    const url = new URL(request.url);
    if (passwordLoginEnabled(env)) {
      return Response.redirect(`${url.origin}/login?next=${encodeURIComponent(url.pathname)}`, 302);
    }
    return htmlForbidden("Anmeldung erforderlich (Cloudflare Access).");
  }
  if (auth.setSessionCookie) {
    return new Response(null, {
      status: 302,
      headers: {
        Location: new URL(request.url).pathname + new URL(request.url).search,
        "Set-Cookie": auth.setSessionCookie,
      },
    });
  }
  return auth.session;
}

function htmlForbidden(msg: string): Response {
  return new Response(
    `<!DOCTYPE html><html lang="de"><body><p>${msg}</p></body></html>`,
    { status: 403, headers: { "Content-Type": "text/html; charset=utf-8" } },
  );
}

export function permissionDeniedResponse(): Response {
  return htmlForbidden("Keine Berechtigung für diese Aktion.");
}