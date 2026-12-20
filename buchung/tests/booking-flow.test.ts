import { env, applyD1Migrations } from "cloudflare:test";
import { describe, expect, it, beforeAll } from "vitest";
import { BookingService } from "../src/booking-service.ts";
import { defaultMockStore } from "../src/unifi/mock.ts";
import { getBooking } from "../src/db.ts";
import type { Env } from "../src/env.ts";

describe("booking lifecycle (UNIFI_MODE=mock)", () => {
  beforeAll(async () => {
    await applyD1Migrations(env.DB, env.TEST_MIGRATIONS);
    defaultMockStore.reset();
  });

  it("creates, updates, cancels with UniFi mock", async () => {
    const e = env as unknown as Env;
    const svc = new BookingService(e);

    const created = await svc.create(
      {
        guestName: "Anna Beispiel",
        guestEmail: "anna@example.com",
        arrivalDate: "2030-06-01",
        departureDate: "2030-06-05",
        createdBy: "admin@test",
      },
      { sendMail: false },
    );
    expect(created.ok).toBe(true);
    if (!created.ok) return;
    expect(created.booking.sync_status).toBe("ok");
    expect(created.booking.unifi_visitor_id).toBeTruthy();

    const pin = await svc.revealPin(created.booking);
    expect(pin).toMatch(/^\d+$/);

    const overlap = await svc.create(
      {
        guestName: "Block",
        guestEmail: "b@example.com",
        arrivalDate: "2030-06-03",
        departureDate: "2030-06-07",
        createdBy: "admin@test",
      },
      { sendMail: false },
    );
    expect(overlap.ok).toBe(false);

    const touchOk = await svc.create(
      {
        guestName: "Touch",
        guestEmail: "t@example.com",
        arrivalDate: "2030-06-05",
        departureDate: "2030-06-08",
        createdBy: "admin@test",
      },
      { sendMail: false },
    );
    expect(touchOk.ok).toBe(true);

    const updated = await svc.updateDates(
      created.booking.id,
      "2030-06-01",
      "2030-06-04",
      false,
    );
    expect(updated.ok).toBe(true);

    await svc.cancel(created.booking.id, false);
    const cancelled = await getBooking(e.DB, created.booking.id);
    expect(cancelled?.status).toBe("cancelled");
  });

  it("retries after mock UniFi failure", async () => {
    const e = env as unknown as Env;
    const svc = new BookingService(e);
    defaultMockStore.failNext = true;
    const created = await svc.create(
      {
        guestName: "Retry Guest",
        guestEmail: "retry@example.com",
        arrivalDate: "2031-01-10",
        departureDate: "2031-01-12",
        createdBy: "admin@test",
      },
      { sendMail: false },
    );
    expect(created.ok).toBe(true);
    if (!created.ok) return;
    expect(created.booking.sync_status).toBe("error");

    const fixed = await svc.syncUnifi(created.booking, { sendMail: false });
    expect(fixed.sync_status).toBe("ok");
  });
});