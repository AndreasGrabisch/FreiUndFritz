import type { DurableObjectNamespace } from "@cloudflare/workers-types";

export type UniFiMode = "container" | "direct" | "mock";
export type AdminRole = "super_admin" | "admin" | "door_helper";

export interface Env {
  DB: D1Database;
  UNIFI_PROXY?: DurableObjectNamespace;

  UNIFI_MODE: string;
  UNIFI_BASE_URL: string;
  UNIFI_ACCESS_TOKEN: string;
  UNIFI_DOOR_ID: string;
  UNIFI_TLS_FINGERPRINT_SHA256?: string;

  ADMIN_PASSWORD?: string;
  SESSION_SECRET: string;
  PIN_ENCRYPTION_KEY: string;

  RESEND_API_KEY?: string;
  MAIL_FROM?: string;

  /** @deprecated Nur noch für Abwärtskompatibilität in Tests */
  ALLOW_CF_ACCESS_HEADER?: string;

  CF_ACCESS_TEAM_DOMAIN?: string;
  CF_ACCESS_AUD?: string;
  /** Inline JWKS JSON (Tests); Produktion: Fetch von /cdn-cgi/access/certs */
  CF_ACCESS_JWKS_JSON?: string;

  ENABLE_PASSWORD_LOGIN?: string;
  BOOTSTRAP_SUPER_ADMIN_EMAIL?: string;
  ALERT_EMAILS?: string;
  /** Wenn gesetzt: nächster Audit-Insert schlägt fehl (nur Tests) */
  AUDIT_SIMULATE_FAILURE?: string;

  TIMEZONE?: string;
  CHECK_IN_TIME?: string;
  CHECK_OUT_TIME?: string;
}

export function getUniFiMode(env: Env): UniFiMode {
  const mode = (env.UNIFI_MODE ?? "container").toLowerCase();
  if (mode === "direct" || mode === "mock" || mode === "container") {
    return mode;
  }
  return "container";
}

export function passwordLoginEnabled(env: Env): boolean {
  return (env.ENABLE_PASSWORD_LOGIN ?? "false").toLowerCase() === "true";
}

export function cfAccessConfigured(env: Env): boolean {
  return Boolean(env.CF_ACCESS_TEAM_DOMAIN?.trim() && env.CF_ACCESS_AUD?.trim());
}

export function parseAlertEmails(env: Env): string[] {
  const raw = env.ALERT_EMAILS?.trim();
  if (!raw) return [];
  return raw
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
}

export function sessionSigningSecret(env: Env): string {
  if (env.SESSION_SECRET?.length >= 16) return env.SESSION_SECRET;
  if (passwordLoginEnabled(env) && env.ADMIN_PASSWORD) {
    return env.ADMIN_PASSWORD;
  }
  throw new Error("SESSION_SECRET fehlt oder ist zu kurz (min. 16 Zeichen).");
}