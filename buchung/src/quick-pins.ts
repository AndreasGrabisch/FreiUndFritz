export type QuickPinStatus = "active" | "revoked";

export interface QuickPin {
  id: string;
  label: string;
  pin_encrypted: string;
  unifi_visitor_id: string | null;
  starts_at: number;
  expires_at: number;
  status: QuickPinStatus;
  created_at: string;
  created_by: string;
}

export function newQuickPinId(): string {
  return crypto.randomUUID();
}

export function rowToQuickPin(row: Record<string, unknown>): QuickPin {
  return {
    id: String(row.id),
    label: String(row.label),
    pin_encrypted: String(row.pin_encrypted),
    unifi_visitor_id: row.unifi_visitor_id != null ? String(row.unifi_visitor_id) : null,
    starts_at: Number(row.starts_at),
    expires_at: Number(row.expires_at),
    status: row.status as QuickPinStatus,
    created_at: String(row.created_at),
    created_by: String(row.created_by),
  };
}

export async function insertQuickPin(
  db: D1Database,
  input: {
    id: string;
    label: string;
    pinEncrypted: string;
    unifiVisitorId: string;
    startsAt: number;
    expiresAt: number;
    createdBy: string;
    nowIso: string;
  },
): Promise<void> {
  await db
    .prepare(
      `INSERT INTO quick_pins (
        id, label, pin_encrypted, unifi_visitor_id,
        starts_at, expires_at, status, created_at, created_by
      ) VALUES (?, ?, ?, ?, ?, ?, 'active', ?, ?)`,
    )
    .bind(
      input.id,
      input.label,
      input.pinEncrypted,
      input.unifiVisitorId,
      input.startsAt,
      input.expiresAt,
      input.nowIso,
      input.createdBy,
    )
    .run();
}

export async function getQuickPin(db: D1Database, id: string): Promise<QuickPin | null> {
  const row = await db.prepare("SELECT * FROM quick_pins WHERE id = ?").bind(id).first();
  return row ? rowToQuickPin(row as Record<string, unknown>) : null;
}

export async function listRecentQuickPins(db: D1Database, limit = 10): Promise<QuickPin[]> {
  const res = await db
    .prepare(`SELECT * FROM quick_pins ORDER BY created_at DESC LIMIT ?`)
    .bind(limit)
    .all();
  return (res.results ?? []).map((r) => rowToQuickPin(r as Record<string, unknown>));
}

export async function revokeQuickPin(db: D1Database, id: string): Promise<"revoked" | "not_found"> {
  const result = await db
    .prepare(`UPDATE quick_pins SET status = 'revoked' WHERE id = ? AND status = 'active'`)
    .bind(id)
    .run();
  if ((result.meta.changes ?? 0) > 0) return "revoked";
  const exists = await getQuickPin(db, id);
  return exists ? "revoked" : "not_found";
}