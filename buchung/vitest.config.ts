import {
  defineWorkersConfig,
  readD1Migrations,
} from "@cloudflare/vitest-pool-workers/config";

const migrations = await readD1Migrations("./migrations");

export default defineWorkersConfig({
  test: {
    include: ["tests/**/*.test.ts"],
    poolOptions: {
      workers: {
        wrangler: { configPath: "./wrangler.vitest.jsonc" },
        miniflare: {
          bindings: {
            TEST_MIGRATIONS: migrations,
            UNIFI_MODE: "mock",
            UNIFI_BASE_URL: "https://example.test:12445",
            UNIFI_DOOR_ID: "door-mock-g3-flex",
            ADMIN_PASSWORD: "test-admin-password",
            SESSION_SECRET: "test-session-secret-32chars-minimum!!",
            PIN_ENCRYPTION_KEY:
              "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef",
            ENABLE_PASSWORD_LOGIN: "true",
            BOOTSTRAP_SUPER_ADMIN_EMAIL: "admin-a@example.invalid",
          },
        },
      },
    },
  },
});