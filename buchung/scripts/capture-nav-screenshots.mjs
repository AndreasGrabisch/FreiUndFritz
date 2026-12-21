/**
 * Navigation UI-Screenshots für Review. Worker auf :8787 mit .dev.vars.screenshot.
 */
import { chromium } from "playwright";
import { mkdir } from "node:fs/promises";

const BASE = process.env.BUCHUNG_BASE_URL ?? "http://127.0.0.1:8787";
const OUT = "/opt/cursor/artifacts";
const EMAIL = "admin-a@example.invalid";
const PASSWORD = process.env.ADMIN_PASSWORD ?? "change-me";

async function login(page, next = "/") {
  await page.goto(`${BASE}/login?next=${encodeURIComponent(next)}`);
  await page.fill("#email", EMAIL);
  await page.fill("#password", PASSWORD);
  await page.getByRole("button", { name: "Anmelden" }).click();
  await page.waitForURL(new RegExp(`${next.replace(/\//g, "\\/")}(\\?|$)`));
}

async function assertMobileLayout(page, label) {
  const metrics = await page.evaluate(() => {
    const doc = document.documentElement;
    return { sw: doc.scrollWidth, cw: doc.clientWidth };
  });
  if (metrics.sw > metrics.cw) {
    throw new Error(`${label}: scrollWidth ${metrics.sw} > clientWidth ${metrics.cw}`);
  }
  const errors = await page.evaluate(() => window.__consoleErrors ?? []);
  if (errors.length > 0) {
    throw new Error(`${label}: console errors: ${errors.join("; ")}`);
  }
}

async function shot(page, filename, width, height) {
  await page.setViewportSize({ width, height });
  if (width <= 420) await assertMobileLayout(page, filename);
  await page.screenshot({ path: `${OUT}/${filename}`, fullPage: false });
}

async function main() {
  await mkdir(OUT, { recursive: true });
  const browser = await chromium.launch();
  const page = await browser.newPage();
  await page.addInitScript(() => {
    window.__consoleErrors = [];
    const orig = console.error;
    console.error = (...args) => {
      window.__consoleErrors.push(args.map(String).join(" "));
      orig.apply(console, args);
    };
    window.addEventListener("error", (e) => {
      window.__consoleErrors.push(String(e.message ?? e));
    });
  });

  await login(page, "/");
  await shot(page, "nav-desktop-kalender.png", 1280, 800);

  await page.goto(`${BASE}/admin/admins`);
  await shot(page, "nav-desktop-admins.png", 1280, 800);

  await login(page, "/");
  await shot(page, "nav-mobile-kalender.png", 390, 844);
  await page.goto(`${BASE}/admin/admins`);
  await shot(page, "nav-mobile-admins.png", 390, 844);
  await page.goto(`${BASE}/admin/audit`);
  await shot(page, "nav-mobile-audit.png", 390, 844);
  await page.goto(`${BASE}/schnell-pin`);
  await shot(page, "nav-mobile-schnellpin.png", 390, 844);

  await browser.close();
  console.log("Saved navigation screenshots under", OUT);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});