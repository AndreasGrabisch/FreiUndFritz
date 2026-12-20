import { describe, expect, it } from "vitest";
import { berlinLocalToUnixSeconds, bookingUnixRange } from "../src/dates.ts";

describe("Europe/Berlin check-in/out", () => {
  it("winter CET: 15:00 maps to UTC+1", () => {
    const unix = berlinLocalToUnixSeconds("2025-01-15", 15, 0);
    expect(new Date(unix * 1000).toISOString()).toBe("2025-01-15T14:00:00.000Z");
  });

  it("summer CEST: 15:00 maps to UTC+2", () => {
    const unix = berlinLocalToUnixSeconds("2025-07-15", 15, 0);
    expect(new Date(unix * 1000).toISOString()).toBe("2025-07-15T13:00:00.000Z");
  });

  it("DST spring forward day still resolves 15:00", () => {
    const unix = berlinLocalToUnixSeconds("2025-03-30", 15, 0);
    expect(new Date(unix * 1000).toISOString()).toBe("2025-03-30T13:00:00.000Z");
  });

  it("checkout 11:00 winter", () => {
    const unix = berlinLocalToUnixSeconds("2025-01-20", 11, 0);
    expect(new Date(unix * 1000).toISOString()).toBe("2025-01-20T10:00:00.000Z");
  });

  it("booking range rejects departure before/equal arrival window", () => {
    expect(() => bookingUnixRange("2025-06-01", "2025-06-01")).toThrow();
  });

  it("booking range for stay", () => {
    const { startsAt, endsAt } = bookingUnixRange("2025-06-01", "2025-06-05");
    expect(startsAt).toBeLessThan(endsAt);
  });
});