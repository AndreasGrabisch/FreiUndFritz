import type { Env } from "./env.ts";
import type { RequestContext } from "./request-context.ts";
import { sha256Hex } from "./request-context.ts";

export type AuditResult = "ok" | "denied" | "error";

export type AuditAction =
  | "auth.login.ok"
  | "auth.login.denied"
  | "auth.logout"
  | "booking.create"
  | "booking.update_dates"
  | "booking.update_guest"
  | "booking.cancel"
  | "booking.sync_retry"
  | "booking.mail_resend"
  | "pin.view"
  | "quick_pin.create"
  | "quick_pin.revoke"
  | "unifi.diagnose"
  | "admin.create"
  | "admin.role_change"
  | "admin.disable"
  | "admin.enable"
  | "audit.export";

export type AuditEntryInput = {
  actorAdminId: string | null;
  actorEmail: string;
  action: AuditAction;
  targetType?: string | null;
  targetId?: string | null;
  result: AuditResult;
  metadata?: Record<string, unknown> | null;
  request?: RequestContext | null;
};

const CRITICAL_ACTIONS = new Set<AuditAction>([
  "auth.login.ok",
  "quick_pin.create",
  "admin.create",
  "admin.role_change",
  "admin.disable",
  "admin.enable",
  "booking.cancel",
]);

export function isCriticalAuditAction(action: AuditAction): boolean {
  return CRITICAL_ACTIONS.has(action);
}

export class AuditWriteError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "AuditWriteError";
  }
}

function newAuditId(): string {
  const bytes = new Uint8Array(10);
  crypto.getRandomValues(bytes);
  return `aud_${[...bytes].map((b) => b.toString(16).padStart(2, "0")).join("")}`;
}

export function sanitizeAuditMetadata(
  meta: Record<string, unknown> | null | undefined,
): Record<string, unknown> | null {
  if (!meta) return null;
  const forbiddenKey = /pin|password|token|secret|jwt|ciphertext/i;
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(meta)) {
    if (forbiddenKey.test(k)) {
      out[k] = "[redacted]";
      continue;
    }
    if (typeof v === "string" && (forbiddenKey.test(v) || v.length > 500)) {
      out[k] = "[redacted]";
      continue;
    }
    out[k] = v;
  }
  return Object.keys(out).length ? out : null;
}

type HashRow = {
  id: string;
  occurred_at: string;
  actor_admin_id: string | null;
  actor_email: string;
  action: string;
  target_type: string | null;
  target_id: string | null;
  result: string;
  metadata_json: string | null;
  ip_hash: string | null;
  user_agent_short: string | null;
  prev_hash: string | null;
};

export async function canonicalHashPayload(row: HashRow): Promise<string> {
  const stable = {
    id: row.id,
    occurred_at: row.occurred_at,
    actor_admin_id: row.actor_admin_id,
    actor_email: row.actor_email,
    action: row.action,
    target_type: row.target_type,
    target_id: row.target_id,
    result: row.result,
    metadata_json: row.metadata_json,
    ip_hash: row.ip_hash,
    user_agent_short: row.user_agent_short,
    prev_hash: row.prev_hash ?? "",
  };
  return JSON.stringify(stable);
}

export async function computeEntryHash(row: HashRow): Promise<string> {
  return sha256Hex(await canonicalHashPayload(row));
}

async function lastEntryHash(db: D1Database): Promise<string | null> {
  const row = await db
    .prepare(
      `SELECT entry_hash FROM audit_log ORDER BY occurred_at DESC, id DESC LIMIT 1`,
    )
    .first<{ entry_hash: string }>();
  return row?.entry_hash ?? null;
}

export async function appendAuditLog(env: Env, input: AuditEntryInput): Promise<string> {
  if ((env.AUDIT_SIMULATE_FAILURE ?? "").toLowerCase() === "true") {
    throw new AuditWriteError("simulated_failure");
  }

  const id = newAuditId();
  const occurredAt = new Date().toISOString();
  const meta = sanitizeAuditMetadata(input.metadata ?? null);
  const metadataJson = meta ? JSON.stringify(meta) : null;
  const prevHash = await lastEntryHash(env.DB);

  const hashRow: HashRow = {
    id,
    occurred_at: occurredAt,
    actor_admin_id: input.actorAdminId,
    actor_email: input.actorEmail,
    action: input.action,
    target_type: input.targetType ?? null,
    target_id: input.targetId ?? null,
    result: input.result,
    metadata_json: metadataJson,
    ip_hash: input.request?.ipHash ?? null,
    user_agent_short: input.request?.userAgentShort ?? null,
    prev_hash: prevHash,
  };

  const entryHash = await computeEntryHash(hashRow);

  await env.DB.prepare(
    `INSERT INTO audit_log (
      id, occurred_at, actor_admin_id, actor_email, action, target_type, target_id,
      result, metadata_json, ip_hash, user_agent_short, prev_hash, entry_hash
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  )
    .bind(
      id,
      occurredAt,
      input.actorAdminId,
      input.actorEmail,
      input.action,
      input.targetType ?? null,
      input.targetId ?? null,
      input.result,
      metadataJson,
      input.request?.ipHash ?? null,
      input.request?.userAgentShort ?? null,
      prevHash,
      entryHash,
    )
    .run();

  return id;
}

export async function appendAuditOrFail(
  env: Env,
  input: AuditEntryInput,
): Promise<string> {
  try {
    return await appendAuditLog(env, input);
  } catch (e) {
    if (isCriticalAuditAction(input.action)) {
      throw new AuditWriteError(e instanceof Error ? e.message : "audit_failed");
    }
    console.error("audit best-effort failed", input.action, e);
    return "";
  }
}

export type AuditListFilters = {
  from?: string;
  to?: string;
  action?: string;
  actorEmail?: string;
  result?: string;
  page?: number;
  pageSize?: number;
};

export type AuditLogRow = {
  id: string;
  occurred_at: string;
  actor_admin_id: string | null;
  actor_email: string;
  action: string;
  target_type: string | null;
  target_id: string | null;
  result: string;
  metadata_json: string | null;
  ip_hash: string | null;
  user_agent_short: string | null;
  prev_hash: string | null;
  entry_hash: string;
};

export async function listAuditLog(
  db: D1Database,
  filters: AuditListFilters,
): Promise<{ rows: AuditLogRow[]; total: number }> {
  const page = Math.max(1, filters.page ?? 1);
  const pageSize = Math.min(50, Math.max(1, filters.pageSize ?? 50));
  const offset = (page - 1) * pageSize;

  const where: string[] = ["1=1"];
  const binds: unknown[] = [];
  if (filters.from) {
    where.push("occurred_at >= ?");
    binds.push(filters.from);
  }
  if (filters.to) {
    where.push("occurred_at <= ?");
    binds.push(filters.to);
  }
  if (filters.action) {
    where.push("action = ?");
    binds.push(filters.action);
  }
  if (filters.actorEmail) {
    where.push("actor_email = ? COLLATE NOCASE");
    binds.push(filters.actorEmail);
  }
  if (filters.result) {
    where.push("result = ?");
    binds.push(filters.result);
  }

  const whereSql = where.join(" AND ");
  const countRow = await db
    .prepare(`SELECT COUNT(*) AS c FROM audit_log WHERE ${whereSql}`)
    .bind(...binds)
    .first<{ c: number }>();

  const rows = await db
    .prepare(
      `SELECT * FROM audit_log WHERE ${whereSql} ORDER BY occurred_at DESC, id DESC LIMIT ? OFFSET ?`,
    )
    .bind(...binds, pageSize, offset)
    .all<AuditLogRow>();

  return { rows: rows.results ?? [], total: Number(countRow?.c ?? 0) };
}

export type ChainVerifyResult = {
  ok: boolean;
  checked: number;
  firstBrokenId: string | null;
  message: string;
};

export async function verifyAuditHashChain(db: D1Database, limit = 5000): Promise<ChainVerifyResult> {
  const res = await db
    .prepare(`SELECT * FROM audit_log ORDER BY occurred_at ASC, id ASC LIMIT ?`)
    .bind(limit)
    .all<AuditLogRow>();

  const rows = res.results ?? [];
  let expectedPrev: string | null = null;
  for (const row of rows) {
    if ((row.prev_hash ?? null) !== expectedPrev) {
      return {
        ok: false,
        checked: rows.indexOf(row),
        firstBrokenId: row.id,
        message: "prev_hash-Kette unterbrochen",
      };
    }
    const hashRow: HashRow = {
      id: row.id,
      occurred_at: row.occurred_at,
      actor_admin_id: row.actor_admin_id,
      actor_email: row.actor_email,
      action: row.action,
      target_type: row.target_type,
      target_id: row.target_id,
      result: row.result,
      metadata_json: row.metadata_json,
      ip_hash: row.ip_hash,
      user_agent_short: row.user_agent_short,
      prev_hash: row.prev_hash,
    };
    const expectedHash = await computeEntryHash(hashRow);
    if (expectedHash !== row.entry_hash) {
      return {
        ok: false,
        checked: rows.indexOf(row) + 1,
        firstBrokenId: row.id,
        message: "entry_hash stimmt nicht",
      };
    }
    expectedPrev = row.entry_hash;
  }
  return {
    ok: true,
    checked: rows.length,
    firstBrokenId: null,
    message: rows.length ? "Kette intakt" : "Keine Einträge",
  };
}

/** Retention in Tagen pro Action-Muster */
export function retentionDaysForAction(action: string): number {
  if (action === "auth.login.denied") return 90;
  if (action === "pin.view") return 90;
  if (action.startsWith("quick_pin.") || action.startsWith("admin.") || action === "audit.export") {
    return 365;
  }
  if (action.startsWith("booking.") || action === "unifi.diagnose" || action.startsWith("auth.")) {
    return 180;
  }
  return 180;
}

export async function pruneAuditLogByRetention(db: D1Database): Promise<number> {
  const res = await db.prepare(`SELECT id, action, occurred_at FROM audit_log`).all<{
    id: string;
    action: string;
    occurred_at: string;
  }>();
  const now = Date.now();
  const toDelete: string[] = [];
  for (const row of res.results ?? []) {
    const days = retentionDaysForAction(row.action);
    const ageMs = now - Date.parse(row.occurred_at);
    if (ageMs > days * 86400_000) toDelete.push(row.id);
  }
  if (!toDelete.length) return 0;
  const chunk = 100;
  let deleted = 0;
  for (let i = 0; i < toDelete.length; i += chunk) {
    const slice = toDelete.slice(i, i + chunk);
    const placeholders = slice.map(() => "?").join(",");
    await db.prepare(`DELETE FROM audit_log WHERE id IN (${placeholders})`).bind(...slice).run();
    deleted += slice.length;
  }
  return deleted;
}

export async function countRecentDeniedByIp(
  db: D1Database,
  ipHash: string,
  windowMinutes = 15,
): Promise<number> {
  const since = new Date(Date.now() - windowMinutes * 60_000).toISOString();
  const row = await db
    .prepare(
      `SELECT COUNT(*) AS c FROM audit_log WHERE action = 'auth.login.denied' AND ip_hash = ? AND occurred_at >= ?`,
    )
    .bind(ipHash, since)
    .first<{ c: number }>();
  return Number(row?.c ?? 0);
}