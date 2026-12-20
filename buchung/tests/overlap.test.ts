import { describe, expect, it } from "vitest";
import { datesOverlap } from "../src/overlap.ts";

describe("overlap rules", () => {
  it("allows same-day turnover (checkout then check-in)", () => {
    expect(datesOverlap("2025-05-01", "2025-05-10", "2025-05-10", "2025-05-20")).toBe(
      false,
    );
  });

  it("rejects overlapping stays", () => {
    expect(datesOverlap("2025-05-01", "2025-05-10", "2025-05-05", "2025-05-15")).toBe(
      true,
    );
  });

  it("allows adjacent non-overlapping", () => {
    expect(datesOverlap("2025-05-01", "2025-05-05", "2025-05-05", "2025-05-09")).toBe(
      false,
    );
  });
});