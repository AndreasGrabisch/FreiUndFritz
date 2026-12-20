import { Container } from "@cloudflare/containers";

/** Durable Object hosting the pinned-TLS HTTPS proxy (see container/). */
export class UnifiTlsProxy extends Container {
  defaultPort = 8080;
  sleepAfter = "2m";
}