/**
 * Lokale UI-Screenshots (Beispieldaten). Voraussetzung: Worker auf :8787 mit ENABLE_PASSWORD_LOGIN=true.
 */
import { chromium } from "playwright";
import { mkdir } from "node:fs/promises";

const BASE = process.env.BUCHUNG_BASE_URL ?? "http://127.0.0.1:8787";
const OUT = "/opt/cursor/artifacts/buchung-admin-ui";

async function login(page) {
  await page.goto(`${BASE}/login?next=/admin/admins`);
  await page.fill("#email", "admin-a@example.invalid");
  await page.fill("#password", process.env.ADMIN_PASSWORD ?? "change-me");
  await page.getByRole("button", { name: "Anmelden" }).click();
  await page.waitForURL(/\/admin\/admins/);
}

async function assertNoHorizontalOverflow(page, label) {
  const metrics = await page.evaluate(() => {
    const doc = document.documentElement;
    return { sw: doc.scrollWidth, cw: doc.clientWidth };
  });
  if (metrics.sw > metrics.cw) {
    throw new Error(`${label}: scrollWidth ${metrics.sw} > clientWidth ${metrics.cw}`);
  }
}

async function shot(page, name, width) {
  await page.setViewportSize({ width, height: Math.round(width * 1.6) });
  if (width <= 640) await assertNoHorizontalOverflow(page, `${name}@${width}`);
  await page.screenshot({ path: `${OUT}/${name}-${width}.png`, fullPage: true });
}

async function main() {
  await mkdir(OUT, { recursive: true });
  const browser = await chromium.launch();
  const page = await browser.newPage();
  await login(page);
  await shot(page, "admin-admins", 1280);
  await shot(page, "admin-admins", 390);
  await page.goto(`${BASE}/admin/audit`);
  await shot(page, "admin-audit", 1280);
  await shot(page, "admin-audit", 390);
  await browser.close();
  console.log("Screenshots:", OUT);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});