import type { Env } from "../env.ts";
import type { Booking } from "../db.ts";
import { createUnifiTransport } from "./transport.ts";
import type { UnifiDoor, UnifiTransport } from "./types.ts";

function splitName(full: string): { first: string; last: string } {
  const parts = full.trim().split(/\s+/);
  if (parts.length === 1) return { first: parts[0]!, last: "-" };
  return { first: parts[0]!, last: parts.slice(1).join(" ") };
}

function authHeaders(env: Env): HeadersInit {
  const h: Record<string, string> = {
    Accept: "application/json",
    "Content-Type": "application/json",
  };
  if (env.UNIFI_ACCESS_TOKEN) {
    h.Authorization = `Bearer ${env.UNIFI_ACCESS_TOKEN}`;
  }
  return h;
}

async function readJson(res: Response): Promise<unknown> {
  const text = await res.text();
  try {
    return text ? JSON.parse(text) : {};
  } catch {
    return { raw: text };
  }
}

function errorMessage(res: Response, body: unknown): string {
  const b = body as { msg?: string; message?: string };
  const detail = b.msg ?? b.message ?? `HTTP ${res.status}`;
  return `UniFi: ${detail}`;
}

export class UnifiClient {
  constructor(
    private env: Env,
    private transport: UnifiTransport = createUnifiTransport(env),
  ) {}

  async listDoors(): Promise<UnifiDoor[]> {
    const res = await this.transport.request("/api/v1/developer/doors", {
      method: "GET",
      headers: authHeaders(this.env),
    });
    const body = await readJson(res);
    if (!res.ok) throw new Error(errorMessage(res, body));
    const data = (body as { data?: UnifiDoor[] }).data ?? [];
    return data.map((d) => ({ id: d.id, name: d.name }));
  }

  async createPin(): Promise<string> {
    const res = await this.transport.request("/api/v1/developer/credentials/pin_codes", {
      method: "POST",
      headers: authHeaders(this.env),
      body: JSON.stringify({}),
    });
    const body = await readJson(res);
    if (!res.ok) throw new Error(errorMessage(res, body));
    const pin = (body as { data?: { pin_code?: string } }).data?.pin_code;
    if (!pin) throw new Error("UniFi: PIN fehlt in Antwort");
    return String(pin);
  }

  async createVisitor(
    booking: Pick<Booking, "guest_name" | "guest_email" | "starts_at" | "ends_at">,
    doorId: string,
  ): Promise<string> {
    const { first, last } = splitName(booking.guest_name);
    const res = await this.transport.request("/api/v1/developer/visitors", {
      method: "POST",
      headers: authHeaders(this.env),
      body: JSON.stringify({
        first_name: first,
        last_name: last,
        email: booking.guest_email,
        start_time: booking.starts_at,
        end_time: booking.ends_at,
        resources: [{ id: doorId, type: "door" }],
      }),
    });
    const body = await readJson(res);
    if (!res.ok) throw new Error(errorMessage(res, body));
    const id = (body as { data?: { id?: string } }).data?.id;
    if (!id) throw new Error("UniFi: Besucher-ID fehlt");
    return id;
  }

  async assignPin(visitorId: string, pin: string): Promise<void> {
    const res = await this.transport.request(
      `/api/v1/developer/visitors/${visitorId}/pin_codes`,
      {
        method: "PUT",
        headers: authHeaders(this.env),
        body: JSON.stringify({ pin_code: pin }),
      },
    );
    const body = await readJson(res);
    if (!res.ok) throw new Error(errorMessage(res, body));
  }

  async updateVisitor(
    visitorId: string,
    booking: Pick<Booking, "guest_name" | "guest_email" | "starts_at" | "ends_at">,
  ): Promise<void> {
    const { first, last } = splitName(booking.guest_name);
    const res = await this.transport.request(`/api/v1/developer/visitors/${visitorId}`, {
      method: "PUT",
      headers: authHeaders(this.env),
      body: JSON.stringify({
        first_name: first,
        last_name: last,
        email: booking.guest_email,
        start_time: booking.starts_at,
        end_time: booking.ends_at,
      }),
    });
    const body = await readJson(res);
    if (!res.ok) throw new Error(errorMessage(res, body));
  }

  async deleteVisitor(visitorId: string): Promise<void> {
    const res = await this.transport.request(`/api/v1/developer/visitors/${visitorId}`, {
      method: "DELETE",
      headers: authHeaders(this.env),
    });
    if (res.status === 404) return;
    const body = await readJson(res);
    if (!res.ok) throw new Error(errorMessage(res, body));
  }

  /** Full provision flow for a new or retry sync. */
  async provisionBooking(
    booking: Booking,
    options?: { existingVisitorId?: string | null },
  ): Promise<{ visitorId: string; pin: string }> {
    const doorId = this.env.UNIFI_DOOR_ID;
    if (!doorId) throw new Error("UNIFI_DOOR_ID ist nicht konfiguriert.");

    if (options?.existingVisitorId) {
      await this.updateVisitor(options.existingVisitorId, booking);
      const pinRes = await this.transport.request(
        `/api/v1/developer/visitors/${options.existingVisitorId}/pin_codes`,
        { method: "GET", headers: authHeaders(this.env) },
      );
      if (pinRes.ok) {
        const body = await readJson(pinRes);
        const existingPin = (body as { data?: { pin_code?: string } }).data?.pin_code;
        if (existingPin) {
          return { visitorId: options.existingVisitorId, pin: String(existingPin) };
        }
      }
      const pin = await this.createPin();
      await this.assignPin(options.existingVisitorId, pin);
      return { visitorId: options.existingVisitorId, pin };
    }

    const pin = await this.createPin();
    const visitorId = await this.createVisitor(booking, doorId);
    await this.assignPin(visitorId, pin);
    return { visitorId, pin };
  }
}