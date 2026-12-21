import type { Env } from "./env.ts";
import { importPinKey, encryptPin, decryptPin } from "./crypto.ts";
import {
  getQuickPin,
  insertQuickPin,
  newQuickPinId,
  revokeQuickPin,
  type QuickPin,
} from "./quick-pins.ts";
import { UnifiClient } from "./unifi/client.ts";

const DEFAULT_LABEL = "Kurzzeit-PIN";
const QUICK_PIN_SECONDS = 5 * 60;

export function sanitizeQuickPinLabel(raw: string): string {
  const trimmed = raw.trim() || DEFAULT_LABEL;
  const cleaned = trimmed.replace(/[\x00-\x1f<>]/g, " ").replace(/\s+/g, " ").trim();
  return cleaned.slice(0, 80) || DEFAULT_LABEL;
}

export type QuickPinDisplayStatus = "aktiv" | "abgelaufen" | "widerrufen";

export function quickPinDisplayStatus(pin: QuickPin, nowUnix: number): QuickPinDisplayStatus {
  if (pin.status === "revoked") return "widerrufen";
  if (pin.expires_at <= nowUnix) return "abgelaufen";
  return "aktiv";
}

export class QuickPinService {
  constructor(private env: Env) {}

  private nowIso(): string {
    return new Date().toISOString();
  }

  async create(labelInput: string, createdBy: string, presetId?: string): Promise<QuickPin> {
    const label = sanitizeQuickPinLabel(labelInput);
    const doorId = this.env.UNIFI_DOOR_ID;
    if (!doorId) throw new Error("UNIFI_DOOR_ID ist nicht konfiguriert.");

    const startsAt = Math.floor(Date.now() / 1000);
    const expiresAt = startsAt + QUICK_PIN_SECONDS;

    const client = new UnifiClient(this.env);
    const pin = await client.createPin();
    const visitorId = await client.createVisitor(
      {
        guest_name: `Kurzzeit ${label}`,
        guest_email: "",
        starts_at: startsAt,
        ends_at: expiresAt,
      },
      doorId,
    );
    await client.assignPin(visitorId, pin);

    const key = await importPinKey(this.env.PIN_ENCRYPTION_KEY);
    const pinEncrypted = await encryptPin(key, pin);
    const id = presetId ?? newQuickPinId();
    const nowIso = this.nowIso();
    await insertQuickPin(this.env.DB, {
      id,
      label,
      pinEncrypted,
      unifiVisitorId: visitorId,
      startsAt,
      expiresAt,
      createdBy,
      nowIso,
    });
    return (await getQuickPin(this.env.DB, id))!;
  }

  async revealPin(pin: QuickPin): Promise<string | null> {
    if (pin.status === "revoked") return null;
    const key = await importPinKey(this.env.PIN_ENCRYPTION_KEY);
    return decryptPin(key, pin.pin_encrypted);
  }

  async revoke(id: string): Promise<{ ok: boolean; message: string }> {
    const existing = await getQuickPin(this.env.DB, id);
    if (!existing) return { ok: false, message: "PIN nicht gefunden." };
    if (existing.status === "revoked") return { ok: true, message: "Bereits widerrufen." };

    const client = new UnifiClient(this.env);
    if (existing.unifi_visitor_id) {
      await client.deleteVisitor(existing.unifi_visitor_id);
    }
    const result = await revokeQuickPin(this.env.DB, id);
    if (result === "not_found") return { ok: false, message: "PIN nicht gefunden." };
    return { ok: true, message: "PIN widerrufen." };
  }
}