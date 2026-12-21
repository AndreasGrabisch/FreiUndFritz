import {
  env,
  applyD1Migrations,
  createExecutionContext,
  waitOnExecutionContext,
} from "cloudflare:test";
import { describe, expect, it, beforeAll } from "vitest";
import worker from "../src/index.ts";
import { seedActiveAdmin } from "./helpers/seed-admin.ts";
import { adminNav, renderAppHeader } from "../src/html/layout.ts";
import type { AdminUser } from "../src/admin-users.ts";

const SUPER = "admin-a@example.invalid";
const ADMIN_B = "admin-b@example.invalid";
const HELPER = "door-helper@example.invalid";

function userStub(email: string, role: AdminUser["role"]): AdminUser {
  return {
    id: "stub",
    email,
    display_name: null,
    role,
    status: "active",
    created_at: "2026-01-01T00:00:00Z",
    updated_at: "2026-01-01T00:00:00Z",
    created_by_admin_id: null,
    disabled_at: null,
    disabled_by_admin_id: null,
    notes: null,
  };
}

async function login(email: string): Promise<string> {
  const loginReq = new Request("http://example.com/login", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: `email=${encodeURIComponent(email)}&password=test-admin-password&next=/`,
  });
  const ctx = createExecutionContext();
  const loginRes = await worker.fetch(loginReq, env, ctx);
  await waitOnExecutionContext(ctx);
  const cookie = loginRes.headers.get("Set-Cookie");
  expect(cookie).toBeTruthy();
  return cookie ?? "";
}

describe("layout navigation", () => {
  beforeAll(async () => {
    await applyD1Migrations(env.DB, env.TEST_MIGRATIONS);
    await seedActiveAdmin(env, SUPER, "super_admin");
    await seedActiveAdmin(env, ADMIN_B, "admin");
    await seedActiveAdmin(env, HELPER, "door_helper");
  });

  it("marks calendar as active on /", () => {
    const html = renderAppHeader({ user: userStub(SUPER, "super_admin"), path: "/" });
    expect(html).toContain('href="/"');
    expect(html).toContain('aria-current="page"');
    expect(html.match(/aria-current="page"/g)?.length).toBe(1);
    expect(html).toContain(">Kalender</a>");
  });

  it("super_admin nav includes Admins and omits it for admin", () => {
    const superHtml = adminNav(userStub(SUPER, "super_admin"), "/admin/admins");
    expect(superHtml).toContain('href="/admin/admins"');
    expect(superHtml).toContain('aria-current="page"');
    const adminHtml = adminNav(userStub(ADMIN_B, "admin"), "/");
    expect(adminHtml).not.toContain("/admin/admins");
    expect(adminHtml).toContain("Kalender");
  });

  it("door_helper nav only shows 5-Min-PIN", () => {
    const html = adminNav(userStub(HELPER, "door_helper"), "/schnell-pin");
    expect(html).toContain("5-Min-PIN");
    expect(html).not.toContain("Kalender");
    expect(html).not.toContain("Audit");
    expect(html).toContain('aria-current="page"');
  });

  it("logout sits in header bar, not inside pill nav", async () => {
    const cookie = await login(SUPER);
    const req = new Request("http://example.com/", { headers: { Cookie: cookie } });
    const ctx = createExecutionContext();
    const res = await worker.fetch(req, env, ctx);
    await waitOnExecutionContext(ctx);
    const html = await res.text();
    expect(html).toContain('class="logout-form"');
    expect(html).toContain('aria-label="Hauptnavigation"');
    const navInner = html.match(/<nav class="header-nav"[^>]*>([\s\S]*?)<\/nav>/)?.[1] ?? "";
    expect(navInner).not.toContain("Abmelden");
    expect(html).toContain(">Abmelden</button>");
  });
});