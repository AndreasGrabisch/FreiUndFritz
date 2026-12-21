import { env, applyD1Migrations } from "cloudflare:test";
import { describe, expect, it, beforeAll } from "vitest";
import { appendAuditLog, pruneAuditLogByRetention, retentionDaysForAction, countRecentDeniedByIp } from "../src/audit.ts";
import { ipHashForAudit } from "../src/request-context.ts";

describe("audit retention & alert counters", () => {
  beforeAll(async () => {
    await applyD1Migrations(env.DB, env.TEST_MIGRATIONS);
  });

  it("assigns retention days per action", () => {
    expect(retentionDaysForAction("auth.login.denied")).toBe(90);
    expect(retentionDaysForAction("quick_pin.create")).toBe(365);
    expect(retentionDaysForAction("booking.create")).toBe(180);
  });

  it("prunes old audit rows", async () => {
    const old = new Date(Date.now() - 400 * 86400_000).toISOString();
    await env.DB.prepare(
      `INSERT INTO audit_log (id, occurred_at, actor_email, action, result, entry_hash, prev_hash)
       VALUES ('aud_old', ?, 'x@example.invalid', 'auth.login.denied', 'denied', 'hash1', NULL)`,
    )
      .bind(old)
      .run();
    const deleted = await pruneAuditLogByRetention(env.DB);
    expect(deleted).toBeGreaterThanOrEqual(1);
  });

  it("counts recent denied logins per ip hash", async () => {
    await env.DB.prepare("DELETE FROM audit_log").run();
    const ipHash = await ipHashForAudit("203.0.113.10");
    for (let i = 0; i < 3; i++) {
      await appendAuditLog(env, {
        actorAdminId: null,
        actorEmail: "x@example.invalid",
        action: "auth.login.denied",
        result: "denied",
        request: { ipHash, userAgentShort: "test", clientIp: "203.0.113.10" },
      });
    }
    const count = await countRecentDeniedByIp(env.DB, ipHash!);
    expect(count).toBe(3);
  });
});