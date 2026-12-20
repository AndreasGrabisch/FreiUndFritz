import { Container, getContainer } from "@cloudflare/containers";
import type { Env } from "../env.ts";
import { getUniFiMode } from "../env.ts";
import { createMockTransport, defaultMockStore } from "./mock.ts";
import type { UnifiTransport } from "./types.ts";

export function createUnifiTransport(env: Env): UnifiTransport {
  const mode = getUniFiMode(env);
  if (mode === "mock") {
    return createMockTransport(defaultMockStore);
  }

  const base = env.UNIFI_BASE_URL.replace(/\/$/, "");

  if (mode === "direct") {
    return {
      request(path: string, init?: RequestInit) {
        const url = `${base}${path}`;
        return fetch(url, init);
      },
    };
  }

  return {
    async request(path: string, init?: RequestInit) {
      if (!env.UNIFI_PROXY) {
        throw new Error("UNIFI_PROXY Binding fehlt (Container-Modus).");
      }
      const container = getContainer(
        env.UNIFI_PROXY as DurableObjectNamespace<Container>,
        "unifi-proxy",
      );
      const target = `http://container${path}`;
      const headers = new Headers(init?.headers);
      headers.set("X-Upstream-Base", base);
      return container.fetch(
        new Request(target, {
          method: init?.method ?? "GET",
          headers,
          body: init?.body ?? null,
        }),
      );
    },
  };
}