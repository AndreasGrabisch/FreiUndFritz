import { describe, expect, it } from "vitest";
import { roleHasPermission } from "../src/permissions.ts";

describe("role matrix", () => {
  it("super_admin has export", () => {
    expect(roleHasPermission("super_admin", "audit_export")).toBe(true);
    expect(roleHasPermission("super_admin", "admin_manage")).toBe(true);
  });

  it("admin has audit read but not export", () => {
    expect(roleHasPermission("admin", "audit_read")).toBe(true);
    expect(roleHasPermission("admin", "audit_export")).toBe(false);
    expect(roleHasPermission("admin", "unifi_diagnose")).toBe(true);
  });

  it("door_helper only quick_pin", () => {
    expect(roleHasPermission("door_helper", "quick_pin")).toBe(true);
    expect(roleHasPermission("door_helper", "calendar")).toBe(false);
    expect(roleHasPermission("door_helper", "audit_read")).toBe(false);
  });
});