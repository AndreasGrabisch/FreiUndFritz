import { env, applyD1Migrations, createExecutionContext, waitOnExecutionContext } from "cloudflare:test";
import { describe, expect, it, beforeAll } from "vitest";
import worker from "../src/index.ts";

describe("auth protection", () => {
  beforeAll(async () => {
    await applyD1Migrations(env.DB, env.TEST_MIGRATIONS);
  });

  it("redirects unauthenticated users to /login", async () => {
    const req = new Request("http://example.com/");
    const ctx = createExecutionContext();
    const res = await worker.fetch(req, env, ctx);
    await waitOnExecutionContext(ctx);
    expect(res.status).toBe(302);
    expect(res.headers.get("Location")).toContain("/login");
  });

  it("redirects unauthenticated users from /schnell-pin to /login", async () => {
    const req = new Request("http://example.com/schnell-pin");
    const ctx = createExecutionContext();
    const res = await worker.fetch(req, env, ctx);
    await waitOnExecutionContext(ctx);
    expect(res.status).toBe(302);
    expect(res.headers.get("Location")).toContain("/login");
  });

  it("allows login and accesses calendar", async () => {
    const loginReq = new Request("http://example.com/login", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: "password=test-admin-password&next=/",
    });
    const ctx1 = createExecutionContext();
    const loginRes = await worker.fetch(loginReq, env, ctx1);
    await waitOnExecutionContext(ctx1);
    expect(loginRes.status).toBe(302);
    const cookie = loginRes.headers.get("Set-Cookie");
    expect(cookie).toBeTruthy();

    const homeReq = new Request("http://example.com/", {
      headers: { Cookie: cookie ?? "" },
    });
    const ctx2 = createExecutionContext();
    const homeRes = await worker.fetch(homeReq, env, ctx2);
    await waitOnExecutionContext(ctx2);
    expect(homeRes.status).toBe(200);
    const html = await homeRes.text();
    expect(html).toContain("Kalender");
  });
});