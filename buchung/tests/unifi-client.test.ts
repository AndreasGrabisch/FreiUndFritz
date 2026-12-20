import { describe, expect, it } from "vitest";
import { UnifiClient } from "../src/unifi/client.ts";
import type { Env } from "../src/env.ts";
import type { UnifiTransport } from "../src/unifi/types.ts";

const baseEnv = {
  UNIFI_MODE: "mock",
  UNIFI_BASE_URL: "https://example.test",
  UNIFI_ACCESS_TOKEN: "token",
  UNIFI_DOOR_ID: "door-1",
} as unknown as Env;

function clientWithTransport(transport: UnifiTransport): UnifiClient {
  return new UnifiClient(baseEnv, transport);
}

describe("UnifiClient.createPin", () => {
  it("parses real UniFi wire format (data is PIN string)", async () => {
    const transport: UnifiTransport = {
      async request() {
        return Response.json({
          code: "SUCCESS",
          data: "57301208",
          msg: "success",
        });
      },
    };
    const pin = await clientWithTransport(transport).createPin();
    expect(pin).toBe("57301208");
  });

  it("accepts legacy object format with pin_code", async () => {
    const transport: UnifiTransport = {
      async request() {
        return Response.json({
          code: "SUCCESS",
          data: { pin_code: "48291037" },
          msg: "success",
        });
      },
    };
    const pin = await clientWithTransport(transport).createPin();
    expect(pin).toBe("48291037");
  });

  it("rejects HTTP 200 with non-SUCCESS API code", async () => {
    const transport: UnifiTransport = {
      async request() {
        return Response.json(
          { code: "CODE_ERR_FORBIDDEN", msg: "permission denied" },
          { status: 200 },
        );
      },
    };
    await expect(clientWithTransport(transport).createPin()).rejects.toThrow(
      "UniFi: permission denied",
    );
  });
});

describe("UnifiClient.createVisitor", () => {
  it("sends visit_reason Others for one-off visitors", async () => {
    let captured: Record<string, unknown> | undefined;
    const transport: UnifiTransport = {
      async request(_path, init) {
        captured = JSON.parse(init?.body as string);
        return Response.json({ code: "SUCCESS", data: { id: "visitor-1" }, msg: "success" });
      },
    };
    await clientWithTransport(transport).createVisitor(
      {
        guest_name: "Ada Lovelace",
        guest_email: "ada@example.com",
        starts_at: 1_700_000_000,
        ends_at: 1_700_086_400,
      },
      "door-1",
    );
    expect(captured?.visit_reason).toBe("Others");
  });
});