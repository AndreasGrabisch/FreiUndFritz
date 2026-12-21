import type { Env, AdminRole } from "./env.ts";

export type AdminStatus = "invited" | "active" | "disabled";

export type AdminUser = {
  id: string;
  email: string;
  display_name: string | null;
  role: AdminRole;
  status: AdminStatus;
  created_at: string;
  created_by_admin_id: string | null;
  updated_at: string;
  disabled_at: string | null;
  disabled_by_admin_id: string | null;
  notes: string | null;
};

export function newAdminUserId(): string {
  const bytes = new Uint8Array(8);
  crypto.getRandomValues(bytes);
  return `adm_${[...bytes].map((b) => b.toString(16).padStart(2, "0")).join("")}`;
}

function rowToAdmin(row: Record<string, unknown>): AdminUser {
  return {
    id: String(row.id),
    email: String(row.email),
    display_name: row.display_name != null ? String(row.display_name) : null,
    role: row.role as AdminRole,
    status: row.status as AdminStatus,
    created_at: String(row.created_at),
    created_by_admin_id:
      row.created_by_admin_id != null ? String(row.created_by_admin_id) : null,
    updated_at: String(row.updated_at),
    disabled_at: row.disabled_at != null ? String(row.disabled_at) : null,
    disabled_by_admin_id:
      row.disabled_by_admin_id != null ? String(row.disabled_by_admin_id) : null,
    notes: row.notes != null ? String(row.notes) : null,
  };
}

export async function getAdminByEmail(db: D1Database, email: string): Promise<AdminUser | null> {
  const row = await db
    .prepare("SELECT * FROM admin_users WHERE email = ? COLLATE NOCASE LIMIT 1")
    .bind(email.toLowerCase())
    .first<Record<string, unknown>>();
  return row ? rowToAdmin(row) : null;
}

export async function getAdminById(db: D1Database, id: string): Promise<AdminUser | null> {
  const row = await db
    .prepare("SELECT * FROM admin_users WHERE id = ? LIMIT 1")
    .bind(id)
    .first<Record<string, unknown>>();
  return row ? rowToAdmin(row) : null;
}

export async function listAdminUsers(db: D1Database): Promise<AdminUser[]> {
  const res = await db
    .prepare("SELECT * FROM admin_users ORDER BY email COLLATE NOCASE")
    .all<Record<string, unknown>>();
  return (res.results ?? []).map(rowToAdmin);
}

export async function countActiveSuperAdmins(db: D1Database, excludeId?: string): Promise<number> {
  const sql = excludeId
    ? `SELECT COUNT(*) AS c FROM admin_users WHERE role = 'super_admin' AND status IN ('invited','active') AND id != ?`
    : `SELECT COUNT(*) AS c FROM admin_users WHERE role = 'super_admin' AND status IN ('invited','active')`;
  const stmt = excludeId ? db.prepare(sql).bind(excludeId) : db.prepare(sql);
  const row = await stmt.first<{ c: number }>();
  return Number(row?.c ?? 0);
}

export type CreateAdminInput = {
  email: string;
  role: AdminRole;
  displayName?: string;
  notes?: string;
  createdByAdminId: string | null;
};

export async function createAdminUser(db: D1Database, input: CreateAdminInput): Promise<AdminUser> {
  const now = new Date().toISOString();
  const id = newAdminUserId();
  await db
    .prepare(
      `INSERT INTO admin_users (id, email, display_name, role, status, created_at, created_by_admin_id, updated_at, notes)
       VALUES (?, ?, ?, ?, 'invited', ?, ?, ?, ?)`,
    )
    .bind(
      id,
      input.email.toLowerCase(),
      input.displayName ?? null,
      input.role,
      now,
      input.createdByAdminId,
      now,
      input.notes ?? null,
    )
    .run();
  return (await getAdminById(db, id))!;
}

export async function activateInvitedAdmin(db: D1Database, id: string): Promise<AdminUser> {
  const now = new Date().toISOString();
  await db
    .prepare(
      `UPDATE admin_users SET status = 'active', updated_at = ? WHERE id = ? AND status = 'invited'`,
    )
    .bind(now, id)
    .run();
  return (await getAdminById(db, id))!;
}

export async function updateAdminRole(
  db: D1Database,
  id: string,
  role: AdminRole,
): Promise<AdminUser> {
  const now = new Date().toISOString();
  await db
    .prepare(`UPDATE admin_users SET role = ?, updated_at = ? WHERE id = ?`)
    .bind(role, now, id)
    .run();
  return (await getAdminById(db, id))!;
}

export async function setAdminDisabled(
  db: D1Database,
  id: string,
  disabled: boolean,
  byAdminId: string | null,
): Promise<AdminUser> {
  const now = new Date().toISOString();
  if (disabled) {
    await db
      .prepare(
        `UPDATE admin_users SET status = 'disabled', disabled_at = ?, disabled_by_admin_id = ?, updated_at = ? WHERE id = ?`,
      )
      .bind(now, byAdminId, now, id)
      .run();
  } else {
    await db
      .prepare(
        `UPDATE admin_users SET status = 'active', disabled_at = NULL, disabled_by_admin_id = NULL, updated_at = ? WHERE id = ?`,
      )
      .bind(now, id)
      .run();
  }
  return (await getAdminById(db, id))!;
}

export async function ensureBootstrapSuperAdmin(env: Env): Promise<AdminUser | null> {
  const email = env.BOOTSTRAP_SUPER_ADMIN_EMAIL?.trim().toLowerCase();
  if (!email) return null;
  const existing = await getAdminByEmail(env.DB, email);
  if (existing) return existing;
  const now = new Date().toISOString();
  const id = newAdminUserId();
  await env.DB.prepare(
    `INSERT INTO admin_users (id, email, display_name, role, status, created_at, created_by_admin_id, updated_at)
     VALUES (?, ?, NULL, 'super_admin', 'active', ?, NULL, ?)`,
  )
    .bind(id, email, now, now)
    .run();
  return getAdminById(env.DB, id);
}

export async function assertLastSuperAdminProtected(
  db: D1Database,
  target: AdminUser,
  nextRole?: AdminRole,
  willDisable?: boolean,
): Promise<{ ok: true } | { ok: false; message: string }> {
  if (target.role !== "super_admin") return { ok: true };
  const losingSuper =
    willDisable ||
    (nextRole !== undefined && nextRole !== "super_admin");
  if (!losingSuper) return { ok: true };
  const count = await countActiveSuperAdmins(db, target.id);
  if (count < 1) {
    return {
      ok: false,
      message: "Der letzte aktive Super-Admin kann nicht gesperrt oder herabgestuft werden.",
    };
  }
  return { ok: true };
}