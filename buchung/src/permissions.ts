import type { AdminRole } from "./env.ts";

export type Permission =
  | "calendar"
  | "booking_create"
  | "booking_read"
  | "booking_mutate"
  | "pin_view"
  | "quick_pin"
  | "unifi_diagnose"
  | "admin_manage"
  | "audit_read"
  | "audit_export";

const MATRIX: Record<AdminRole, ReadonlySet<Permission>> = {
  super_admin: new Set([
    "calendar",
    "booking_create",
    "booking_read",
    "booking_mutate",
    "pin_view",
    "quick_pin",
    "unifi_diagnose",
    "admin_manage",
    "audit_read",
    "audit_export",
  ]),
  admin: new Set([
    "calendar",
    "booking_create",
    "booking_read",
    "booking_mutate",
    "pin_view",
    "quick_pin",
    "unifi_diagnose",
    "audit_read",
  ]),
  door_helper: new Set(["quick_pin"]),
};

export function roleHasPermission(role: AdminRole, perm: Permission): boolean {
  return MATRIX[role].has(perm);
}

/** Pfad → erforderliche Berechtigung (nach Auth, vor Handler). */
export function permissionForPath(method: string, path: string): Permission | "auth_only" | null {
  if (path === "/logout") return "auth_only";
  if (path === "/schnell-pin" || /^\/schnell-pin\/[^/]+\/revoke$/.test(path)) return "quick_pin";
  if (path === "/admin/unifi") return "unifi_diagnose";
  if (path === "/admin/admins" || /^\/admin\/admins\//.test(path)) return "admin_manage";
  if (path === "/admin/audit" || path === "/admin/audit/export") return "audit_read";
  if (path === "/") return "calendar";
  if (path === "/buchungen/neu") return method === "GET" ? "booking_create" : "booking_create";
  if (/^\/buchungen\/[^/]+$/.test(path) && method === "GET") return "booking_read";
  if (/^\/buchungen\/[^/]+\//.test(path) && method === "POST") return "booking_mutate";
  return null;
}

export function exportRequiresSuperAdmin(): true {
  return true;
}