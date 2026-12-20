import { env, applyD1Migrations } from "cloudflare:test";
import { describe, expect, it, beforeAll, vi, afterEach } from "vitest";
import { QuickPinService } from "../src/quick-pin-service.ts";
import { defaultMockStore } from "../src/unifi/mock.ts";
import { getQuickPin } from "../src/quick-pins.ts";
import type { Env } from "../src/env.ts";

describe("quick pin (UNIFI_MODE=mock)", () => {
  beforeAll(async () => {
    await applyD1Migrations(env.DB, env.TEST_MIGRATIONS);
    defaultMockStore.reset();
  });

  afterEach(() => {
    defaultMockStore.reset();
  });

  it("creates a 5-minute PIN without touching bookings", async () => {
    const e = env as unknown as Env;
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2030-06-15T10:00:00Z"));

    const bookingsBefore = await e.DB.prepare("SELECT COUNT(*) AS c FROM bookings").first();
    const svc = new QuickPinService(e);

    const created = await svc.create("Handwerker", "admin@test");
    expect(created.expires_at - created.starts_at).toBe(300);
    expect(created.label).toBe("Handwerker");
    expect(created.pin_encrypted).toBeTruthy();
    expect(created.unifi_visitor_id).toBeTruthy();

    const plain = await svc.revealPin(created);
    expect(plain).toMatch(/^\d+$/);

    const row = await getQuickPin(e.DB, created.id);
    expect(row?.pin_encrypted).toBe(created.pin_encrypted);
    expect(row?.pin_encrypted).not.toBe(plain);

    const visitor = [...defaultMockStore.visitors.values()].find(
      (v) => v.first_name === "Kurzzeit" && v.last_name === "Handwerker",
    );
    expect(visitor).toBeTruthy();
    expect(visitor!.end_time - visitor!.start_time).toBe(300);
    expect(visitor!.pin).toBe(plain);

    const bookingsAfter = await e.DB.prepare("SELECT COUNT(*) AS c FROM bookings").first();
    expect(bookingsAfter?.c).toBe(bookingsBefore?.c);

    vi.useRealTimers();
  });

  it("revokes a quick pin and removes UniFi visitor", async () => {
    const e = env as unknown as Env;
    const svc = new QuickPinService(e);
    const created = await svc.create("Paket", "admin@test");
    const visitorId = created.unifi_visitor_id!;

    const revoked = await svc.revoke(created.id);
    expect(revoked.ok).toBe(true);

    const row = await getQuickPin(e.DB, created.id);
    expect(row?.status).toBe("revoked");
    expect(defaultMockStore.visitors.has(visitorId)).toBe(false);
  });
});