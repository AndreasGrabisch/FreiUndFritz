import {
  env,
  applyD1Migrations,
  createExecutionContext,
  waitOnExecutionContext,
} from "cloudflare:test";
import { describe, expect, it, beforeAll, beforeEach } from "vitest";
import worker from "../src/index.ts";
import { seedActiveAdmin } from "./helpers/seed-admin.ts";
import {
  appendAuditLog,
  verifyAuditHashChain,
  computeEntryHash,
  type AuditLogRow,
} from "../src/audit.ts";
import { createAdminUser, setAdminDisabled } from "../src/admin-users.ts";

const SUPER = "admin-a@example.invalid";
const ADMIN_B = "admin-b@example.invalid";
const HELPER = "door-helper@example.invalid";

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

describe("audit log & RBAC", () => {
  beforeAll(async () => {
    await applyD1Migrations(env.DB, env.TEST_MIGRATIONS);
    await seedActiveAdmin(env, SUPER, "super_admin");
    await seedActiveAdmin(env, ADMIN_B, "admin");
    await seedActiveAdmin(env, HELPER, "door_helper");
  });

  beforeEach(async () => {
    await env.DB.prepare("DELETE FROM audit_log").run();
  });

  it("builds verifiable hash chain", async () => {
    await appendAuditLog(env, {
      actorAdminId: null,
      actorEmail: SUPER,
      action: "auth.login.ok",
      result: "ok",
    });
    await appendAuditLog(env, {
      actorAdminId: null,
      actorEmail: SUPER,
      action: "auth.logout",
      result: "ok",
    });
    const chain = await verifyAuditHashChain(env.DB);
    expect(chain.ok).toBe(true);
    expect(chain.checked).toBe(2);
  });

  it("detects tampered entry_hash", async () => {
    await appendAuditLog(env, {
      actorAdminId: null,
      actorEmail: SUPER,
      action: "auth.login.ok",
      result: "ok",
    });
    const row = await env.DB.prepare("SELECT * FROM audit_log LIMIT 1").first<AuditLogRow>();
    await env.DB.prepare("UPDATE audit_log SET entry_hash = ? WHERE id = ?")
      .bind("deadbeef", row!.id)
      .run();
    const chain = await verifyAuditHashChain(env.DB);
    expect(chain.ok).toBe(false);
  });

  it("never stores pin-like metadata", async () => {
    await appendAuditLog(env, {
      actorAdminId: null,
      actorEmail: SUPER,
      action: "pin.view",
      result: "ok",
      metadata: { pin: "123456", guestPin: "9999" },
    });
    const row = await env.DB.prepare("SELECT metadata_json FROM audit_log LIMIT 1").first<{
      metadata_json: string;
    }>();
    expect(row?.metadata_json ?? "").not.toContain("123456");
  });

  it("door_helper blocked from calendar", async () => {
    const cookie = await login(HELPER);
    const req = new Request("http://example.com/", { headers: { Cookie: cookie } });
    const ctx = createExecutionContext();
    const res = await worker.fetch(req, env, ctx);
    await waitOnExecutionContext(ctx);
    expect(res.status).toBe(403);
  });

  it("door_helper can open schnell-pin", async () => {
    const cookie = await login(HELPER);
    const req = new Request("http://example.com/schnell-pin", { headers: { Cookie: cookie } });
    const ctx = createExecutionContext();
    const res = await worker.fetch(req, env, ctx);
    await waitOnExecutionContext(ctx);
    expect(res.status).toBe(200);
  });

  it("admin cannot open /admin/admins", async () => {
    const cookie = await login(ADMIN_B);
    const req = new Request("http://example.com/admin/admins", { headers: { Cookie: cookie } });
    const ctx = createExecutionContext();
    const res = await worker.fetch(req, env, ctx);
    await waitOnExecutionContext(ctx);
    expect(res.status).toBe(403);
  });

  it("disabled admin fail-closed on login", async () => {
    const u = await createAdminUser(env.DB, {
      email: "disabled@example.invalid",
      role: "admin",
      createdByAdminId: null,
    });
    await env.DB.prepare(`UPDATE admin_users SET status = 'active' WHERE id = ?`).bind(u.id).run();
    await setAdminDisabled(env.DB, u.id, true, null);
    const loginReq = new Request("http://example.com/login", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: `email=disabled@example.invalid&password=test-admin-password&next=/`,
    });
    const ctx = createExecutionContext();
    const res = await worker.fetch(loginReq, env, ctx);
    await waitOnExecutionContext(ctx);
    expect(res.status).toBe(403);
  });

  it("fail-closed auth.login when audit simulated failure", async () => {
    const prev = env.AUDIT_SIMULATE_FAILURE;
    env.AUDIT_SIMULATE_FAILURE = "true";
    const loginReq = new Request("http://example.com/login", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: `email=${encodeURIComponent(SUPER)}&password=test-admin-password&next=/`,
    });
    const ctx = createExecutionContext();
    const res = await worker.fetch(loginReq, env, ctx);
    await waitOnExecutionContext(ctx);
    expect(res.status).toBe(403);
    env.AUDIT_SIMULATE_FAILURE = prev;
  });

  it("protects last super_admin from disable", async () => {
    const cookie = await login(SUPER);
    const only = await env.DB.prepare(`SELECT id FROM admin_users WHERE email = ?`)
      .bind(SUPER)
      .first<{ id: string }>();
    const req = new Request(`http://example.com/admin/admins/${only!.id}/disable`, {
      method: "POST",
      headers: { Cookie: cookie },
    });
    const ctx = createExecutionContext();
    const res = await worker.fetch(req, env, ctx);
    await waitOnExecutionContext(ctx);
    expect(res.status).toBe(302);
    expect(res.headers.get("Location")).toContain("err=");
  });
});