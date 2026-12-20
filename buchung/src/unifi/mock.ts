import type { UnifiDoor, UnifiSyncResult, UnifiTransport } from "./types.ts";

/** In-memory UniFi API mock for tests and UNIFI_MODE=mock. */
export class MockUnifiStore {
  doors: UnifiDoor[] = [{ id: "door-mock-g3-flex", name: "UA-G3-Flex (Mock)" }];
  visitors = new Map<
    string,
    {
      first_name: string;
      last_name: string;
      email: string;
      start_time: number;
      end_time: number;
      doorId: string;
      pin: string | null;
    }
  >();
  pins = new Map<string, string>();
  pinSeq = 1000;
  failNext = false;

  reset() {
    this.visitors.clear();
    this.pins.clear();
    this.failNext = false;
    this.pinSeq = 1000;
  }
}

export const defaultMockStore = new MockUnifiStore();

export function createMockTransport(store: MockUnifiStore): UnifiTransport {
  return {
    async request(path: string, init?: RequestInit): Promise<Response> {
      if (store.failNext) {
        store.failNext = false;
        return new Response(JSON.stringify({ msg: "mock failure" }), { status: 503 });
      }

      const method = init?.method ?? "GET";
      const jsonBody = init?.body ? JSON.parse(init.body as string) : undefined;

      if (path === "/api/v1/developer/doors" && method === "GET") {
        return Response.json({ data: store.doors });
      }

      if (path === "/api/v1/developer/credentials/pin_codes" && method === "POST") {
        const pin = String(store.pinSeq++);
        store.pins.set(pin, pin);
        return Response.json({ code: "SUCCESS", data: pin, msg: "success" });
      }

      const pinMatch = /^\/api\/v1\/developer\/visitors\/([^/]+)\/pin_codes$/.exec(path);
      const visitorMatch = /^\/api\/v1\/developer\/visitors\/([^/]+)$/.exec(path);
      if (path === "/api/v1/developer/visitors" && method === "POST") {
        const id = crypto.randomUUID();
        const res = jsonBody.resources?.[0];
        store.visitors.set(id, {
          first_name: jsonBody.first_name,
          last_name: jsonBody.last_name,
          email: jsonBody.email,
          start_time: jsonBody.start_time,
          end_time: jsonBody.end_time,
          doorId: res?.id ?? "door-mock-g3-flex",
          pin: null,
        });
        return Response.json({ data: { id } });
      }

      if (pinMatch && method === "PUT") {
        const id = pinMatch[1]!;
        const v = store.visitors.get(id);
        if (!v) return new Response("not found", { status: 404 });
        v.pin = jsonBody.pin_code;
        return Response.json({ data: { id } });
      }

      if (pinMatch && method === "GET") {
        const id = pinMatch[1]!;
        const v = store.visitors.get(id);
        if (!v) return new Response("not found", { status: 404 });
        return Response.json({ data: { pin_code: v.pin } });
      }

      if (visitorMatch && method === "PUT") {
        const id = visitorMatch[1]!;
        const v = store.visitors.get(id);
        if (!v) return new Response("not found", { status: 404 });
        if (jsonBody.start_time != null) v.start_time = jsonBody.start_time;
        if (jsonBody.end_time != null) v.end_time = jsonBody.end_time;
        if (jsonBody.email != null) v.email = jsonBody.email;
        if (jsonBody.first_name != null) v.first_name = jsonBody.first_name;
        if (jsonBody.last_name != null) v.last_name = jsonBody.last_name;
        return Response.json({ data: { id } });
      }

      if (visitorMatch && method === "DELETE") {
        store.visitors.delete(visitorMatch[1]!);
        return Response.json({ data: {} });
      }

      return new Response(`mock unhandled ${method} ${path}`, { status: 404 });
    },
  };
}

export function mockSyncResultFromStore(store: MockUnifiStore, visitorId: string): UnifiSyncResult | null {
  const v = store.visitors.get(visitorId);
  if (!v?.pin) return null;
  return { visitorId, pin: v.pin };
}