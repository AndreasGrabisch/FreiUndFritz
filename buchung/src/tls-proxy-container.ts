import { Container } from "@cloudflare/containers";
import type { Env } from "./env.ts";

/** Durable Object hosting the pinned-TLS HTTPS proxy (see container/). */
export class UnifiTlsProxy extends Container<Env> {
  constructor(ctx: DurableObjectState<{}>, env: Env) {
    super(ctx, env);
    this.envVars = {
      UNIFI_TLS_FINGERPRINT_SHA256: env.UNIFI_TLS_FINGERPRINT_SHA256 ?? "",
    };
  }

  defaultPort = 8080;
  sleepAfter = "2m";
}