import { describe, expect, it } from "vitest";
import {
  createSessionCookie,
  verifySessionCookie,
  verifyAdminPassword,
  SESSION_COOKIE,
} from "../src/auth.ts";
import type { Env } from "../src/env.ts";

const env = {
  ADMIN_PASSWORD: "test-admin-password",
  SESSION_SECRET: "test-session-secret-32chars-minimum!!",
  ENABLE_PASSWORD_LOGIN: "true",
} as Env;

describe("admin session", () => {
  it("creates and verifies signed cookie", async () => {
    const setCookie = await createSessionCookie(env, "admin@test.de");
    expect(setCookie).toContain(SESSION_COOKIE);
    const header = setCookie.split(";")[0] ?? "";
    const ok = await verifySessionCookie(env, header);
    expect(ok?.email).toBe("admin@test.de");
  });

  it("rejects wrong password", async () => {
    expect(await verifyAdminPassword(env, "wrong")).toBe(false);
    expect(await verifyAdminPassword(env, "test-admin-password")).toBe(true);
  });
});