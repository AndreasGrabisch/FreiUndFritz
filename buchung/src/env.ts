import type { DurableObjectNamespace } from "@cloudflare/workers-types";

export type UniFiMode = "container" | "direct" | "mock";

export interface Env {
  DB: D1Database;
  UNIFI_PROXY?: DurableObjectNamespace;

  UNIFI_MODE: string;
  UNIFI_BASE_URL: string;
  UNIFI_ACCESS_TOKEN: string;
  UNIFI_DOOR_ID: string;
  UNIFI_TLS_FINGERPRINT_SHA256?: string;

  ADMIN_PASSWORD: string;
  SESSION_SECRET: string;
  PIN_ENCRYPTION_KEY: string;

  RESEND_API_KEY?: string;
  MAIL_FROM?: string;

  ALLOW_CF_ACCESS_HEADER?: string;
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

export function cfAccessAllowed(env: Env): boolean {
  return (env.ALLOW_CF_ACCESS_HEADER ?? "false").toLowerCase() === "true";
}