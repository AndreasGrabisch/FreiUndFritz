import { describe, expect, it, beforeAll } from "vitest";
import { env, applyD1Migrations } from "cloudflare:test";
import { verifyCfAccessJwt, clearJwksCacheForTests } from "../src/cf-access-jwt.ts";
import type { Env } from "../src/env.ts";
import { createTestJwtKit } from "./helpers/cf-jwt.ts";

describe("Cloudflare Access JWT", () => {
  let kit: Awaited<ReturnType<typeof createTestJwtKit>>;
  let baseEnv: Env;

  beforeAll(async () => {
    await applyD1Migrations(env.DB, env.TEST_MIGRATIONS);
    kit = await createTestJwtKit();
    baseEnv = {
      ...env,
      CF_ACCESS_TEAM_DOMAIN: kit.teamDomain,
      CF_ACCESS_AUD: kit.aud,
      CF_ACCESS_JWKS_JSON: kit.jwksJson,
    } as Env;
    clearJwksCacheForTests();
  });

  it("accepts valid token", async () => {
    const token = await kit.sign({ email: "admin-a@example.invalid" });
    const res = await verifyCfAccessJwt(baseEnv, token);
    expect(res.ok).toBe(true);
    if (res.ok) expect(res.email).toBe("admin-a@example.invalid");
  });

  it("rejects expired token", async () => {
    const token = await kit.sign({ exp: Math.floor(Date.now() / 1000) - 10 });
    const res = await verifyCfAccessJwt(baseEnv, token);
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.reason).toBe("expired");
  });

  it("rejects wrong aud", async () => {
    const token = await kit.sign({ aud: "wrong-aud" });
    const res = await verifyCfAccessJwt(baseEnv, token);
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.reason).toBe("invalid_aud");
  });

  it("rejects wrong iss", async () => {
    const token = await kit.sign({ iss: "https://evil.example" });
    const res = await verifyCfAccessJwt(baseEnv, token);
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.reason).toBe("invalid_iss");
  });

  it("rejects invalid signature", async () => {
    const token = (await kit.sign({})) + "x";
    const res = await verifyCfAccessJwt(baseEnv, token);
    expect(res.ok).toBe(false);
  });
});