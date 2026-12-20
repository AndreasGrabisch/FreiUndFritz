import type { Env } from "./env.ts";
import { handleRequest } from "./router.ts";
import { runDailyMaintenance } from "./cron.ts";
export { UnifiTlsProxy } from "./tls-proxy-container.ts";

export default {
  async fetch(request: Request, env: Env, _ctx: ExecutionContext): Promise<Response> {
    try {
      return await handleRequest(request, env);
    } catch (e) {
      console.error(e);
      return new Response("Interner Fehler", { status: 500 });
    }
  },
  async scheduled(event: ScheduledEvent, env: Env, ctx: ExecutionContext): Promise<void> {
    ctx.waitUntil(runDailyMaintenance(env));
  },
};