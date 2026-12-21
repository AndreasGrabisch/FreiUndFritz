import type { Env } from "./env.ts";
import { listExpiredVisitors, listSyncErrors, updateSyncState, getBooking } from "./db.ts";
import { UnifiClient } from "./unifi/client.ts";
import { BookingService } from "./booking-service.ts";
import { pruneAuditLogByRetention, verifyAuditHashChain } from "./audit.ts";

export async function runDailyMaintenance(env: Env): Promise<void> {
  const now = Math.floor(Date.now() / 1000);
  const client = new UnifiClient(env);
  const svc = new BookingService(env);

  const expired = await listExpiredVisitors(env.DB, now);
  for (const b of expired) {
    if (!b.unifi_visitor_id) continue;
    try {
      await client.deleteVisitor(b.unifi_visitor_id);
      await updateSyncState(
        env.DB,
        b.id,
        { sync_status: "ok", last_error: null, unifi_visitor_id: null },
        new Date().toISOString(),
      );
    } catch (e) {
      const msg = e instanceof Error ? e.message : "Aufräumen fehlgeschlagen";
      await updateSyncState(
        env.DB,
        b.id,
        { sync_status: "error", last_error: msg },
        new Date().toISOString(),
      );
    }
  }

  const errors = await listSyncErrors(env.DB);
  for (const b of errors) {
    const fresh = (await getBooking(env.DB, b.id)) ?? b;
    await svc.syncUnifi(fresh, { sendMail: false });
  }

  const pruned = await pruneAuditLogByRetention(env.DB);
  if (pruned > 0) {
    console.log(`audit retention: ${pruned} Einträge gelöscht`);
  }

  const chain = await verifyAuditHashChain(env.DB, 5000);
  if (!chain.ok) {
    console.error("audit hash chain broken", chain.firstBrokenId, chain.message);
  }
}