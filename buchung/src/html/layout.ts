import type { AdminUser } from "../admin-users.ts";
import { escapeHtml } from "./layout-core.ts";

export { escapeHtml } from "./layout-core.ts";

export type LayoutNavOptions = {
  user?: AdminUser;
  /** Normalisiert ohne trailing slash, z. B. `/` oder `/admin/audit`. */
  path: string;
};

type NavItem = { href: string; label: string; isActive: (path: string) => boolean };

const baseStyles = `
:root {
  --bg:#f4f6f8; --card:#fff; --text:#1a1a1a; --muted:#5c6570;
  --accent:#1e6b52; --accent-soft:#e8f3ee; --danger:#b42318; --border:#dde3ea;
}
* { box-sizing: border-box; }
html, body { overflow-x:hidden; max-width:100%; }
body { margin:0; font-family: system-ui, -apple-system, Segoe UI, Roboto, sans-serif; background:var(--bg); color:var(--text); line-height:1.45; }
header {
  background:var(--card);
  border-bottom:1px solid var(--border);
  padding:.75rem 1rem .85rem;
  box-shadow:0 1px 0 rgba(15,23,42,.04);
}
header .shell { max-width:1120px; margin:0 auto; }
.header-bar {
  display:grid;
  grid-template-columns:minmax(0, 1fr) auto;
  grid-template-areas:"title logout" "nav nav";
  gap:.55rem .75rem;
  align-items:center;
}
.header-bar h1 {
  grid-area:title;
  font-size:1.02rem;
  margin:0;
  font-weight:650;
  letter-spacing:-.01em;
  color:var(--text);
}
.logout-form { grid-area:logout; margin:0; flex-shrink:0; }
.btn.logout {
  padding:.42rem .8rem;
  font-size:.85rem;
  font-weight:500;
  border-radius:999px;
  line-height:1.2;
}
.header-nav {
  grid-area:nav;
  display:flex;
  flex-wrap:nowrap;
  gap:.35rem;
  overflow-x:auto;
  -webkit-overflow-scrolling:touch;
  scroll-snap-type:x proximity;
  padding:.1rem .15rem .2rem;
  margin:0 -.15rem;
  scrollbar-width:none;
}
.header-nav::-webkit-scrollbar { display:none; }
.nav-pill {
  display:inline-flex;
  align-items:center;
  justify-content:center;
  min-height:2.5rem;
  padding:0 .9rem;
  border-radius:999px;
  white-space:nowrap;
  scroll-snap-align:start;
  flex-shrink:0;
  color:var(--muted);
  background:var(--bg);
  border:1px solid var(--border);
  text-decoration:none;
  font-size:.875rem;
  font-weight:550;
  transition:background .15s ease, color .15s ease, border-color .15s ease;
}
.nav-pill:hover {
  color:var(--text);
  background:#eef2f6;
  border-color:#cdd6e0;
}
.nav-pill.is-active {
  background:var(--accent);
  color:#fff;
  border-color:var(--accent);
  box-shadow:0 1px 2px rgba(30,107,82,.22);
}
.nav-pill.is-active:hover {
  background:#185a45;
  border-color:#185a45;
  color:#fff;
}
@media (min-width: 960px) {
  header { padding:.85rem 1.25rem .95rem; }
  .header-bar {
    grid-template-columns:auto minmax(0, 1fr) auto;
    grid-template-areas:"title nav logout";
    gap:.75rem 1.25rem;
  }
  .header-bar h1 { font-size:1.08rem; }
  .header-nav {
    flex-wrap:wrap;
    overflow-x:visible;
    justify-content:flex-start;
    margin:0;
    padding:.1rem 0;
  }
}
main { max-width:1120px; margin:0 auto; padding:1rem; overflow-x:hidden; }
.card { background:var(--card); border:1px solid var(--border); border-radius:10px; padding:1rem 1.1rem; margin-bottom:1rem; max-width:100%; overflow:hidden; }
.table-scroll { overflow-x:auto; max-width:100%; -webkit-overflow-scrolling:touch; }
.table-scroll table { min-width:36rem; }
.admin-mobile-list { display:none; }
.admin-mobile-item { border:1px solid var(--border); border-radius:8px; padding:.75rem; margin-bottom:.65rem; }
.admin-mobile-item dl { margin:0; display:grid; grid-template-columns:5.5rem 1fr; gap:.25rem .5rem; font-size:.9rem; }
.admin-mobile-item dt { color:var(--muted); margin:0; }
.admin-mobile-item dd { margin:0; word-break:break-word; }
.admin-mobile-item .role-form { margin-top:.5rem; display:flex; flex-direction:column; gap:.35rem; }
.admin-mobile-item select { width:100%; min-width:0; }
h2 { margin:0 0 .75rem; font-size:1.15rem; }
.muted { color:var(--muted); font-size:.9rem; }
.btn { display:inline-block; background:var(--accent); color:#fff; border:0; padding:.55rem 1rem; border-radius:8px; text-decoration:none; font-size:.95rem; cursor:pointer; }
.btn.secondary { background:#e8edf2; color:var(--text); }
.btn.danger { background:var(--danger); }
.btn.block { display:block; width:100%; text-align:center; padding:.85rem 1rem; font-size:1.05rem; }
.pin-code { font-size:2.25rem; font-weight:700; letter-spacing:.35em; font-variant-numeric: tabular-nums; text-align:center; margin:.75rem 0; }
.pin-actions { display:flex; gap:.5rem; justify-content:center; flex-wrap:wrap; }
.quick-list { display:flex; flex-direction:column; gap:.75rem; }
.quick-item { border:1px solid var(--border); border-radius:10px; padding:.85rem 1rem; background:#fff; }
.quick-item h3 { margin:0 0 .35rem; font-size:1rem; }
.form-grid { display:grid; gap:.75rem; }
label { display:block; font-weight:500; margin-bottom:.25rem; }
input[type=text], input[type=email], input[type=date], input[type=password], select { width:100%; padding:.5rem .6rem; border:1px solid var(--border); border-radius:8px; font-size:1rem; }
.flash { padding:.65rem .8rem; border-radius:8px; margin-bottom:1rem; }
.flash.ok { background:#e8f5ef; color:#0d4d36; }
.flash.err { background:#fdecec; color:#8a1f17; }
.flash.info { background:#eef3fa; color:#264066; }
table { width:100%; border-collapse: collapse; font-size:.95rem; }
th, td { text-align:left; padding:.45rem .35rem; border-bottom:1px solid var(--border); vertical-align:top; }
.cal { display:grid; grid-template-columns: repeat(7, 1fr); gap:4px; }
.cal .dow { font-size:.75rem; color:var(--muted); text-align:center; }
.cal .day { min-height:2.4rem; border:1px solid var(--border); border-radius:6px; padding:2px 4px; font-size:.85rem; background:#fff; }
.cal .day.busy { background:#d4ece3; border-color:#9fd4bf; }
.cal .day.out { opacity:.35; }
.badge { display:inline-block; padding:.15rem .45rem; border-radius:999px; font-size:.75rem; font-weight:600; }
.badge.ok { background:#d4ece3; color:#0d4d36; }
.badge.err { background:#fde0de; color:#8a1f17; }
.badge.pending { background:#fff3cd; color:#7a5b00; }
.privacy-note { font-size:.8rem; color:var(--muted); margin:.35rem 0 0; }
.toolbar { display:flex; flex-wrap:wrap; gap:.5rem; align-items:center; margin-bottom:1rem; }
.filter-grid { display:grid; grid-template-columns: repeat(auto-fill, minmax(140px, 1fr)); gap:.5rem; margin-bottom:1rem; }
@media (max-width: 640px) {
  .admin-table-desktop { display:none; }
  .admin-mobile-list { display:block; }
  .table-scroll { display:none; }
}
@media (min-width: 641px) {
  .admin-mobile-list { display:none; }
}
`;

function normalizePath(path: string): string {
  const p = path.replace(/\/$/, "") || "/";
  return p;
}

function navItemsForUser(user: AdminUser): NavItem[] {
  const role = user.role;
  const items: NavItem[] = [];
  if (role === "super_admin" || role === "admin") {
    items.push({
      href: "/",
      label: "Kalender",
      isActive: (p) => p === "/",
    });
    items.push({
      href: "/buchungen/neu",
      label: "Neue Buchung",
      isActive: (p) => p === "/buchungen/neu",
    });
  }
  if (role === "super_admin" || role === "admin" || role === "door_helper") {
    items.push({
      href: "/schnell-pin",
      label: "5-Min-PIN",
      isActive: (p) => p === "/schnell-pin" || p.startsWith("/schnell-pin/"),
    });
  }
  if (role === "super_admin" || role === "admin") {
    items.push({
      href: "/admin/unifi",
      label: "UniFi",
      isActive: (p) => p === "/admin/unifi",
    });
    items.push({
      href: "/admin/audit",
      label: "Audit",
      isActive: (p) => p === "/admin/audit" || p.startsWith("/admin/audit/"),
    });
  }
  if (role === "super_admin") {
    items.push({
      href: "/admin/admins",
      label: "Admins",
      isActive: (p) => p === "/admin/admins" || p.startsWith("/admin/admins/"),
    });
  }
  return items;
}

function renderNavPills(user: AdminUser, path: string): string {
  const norm = normalizePath(path);
  const items = navItemsForUser(user);
  return items
    .map((item) => {
      const active = item.isActive(norm);
      const cls = active ? "nav-pill is-active" : "nav-pill";
      const aria = active ? ' aria-current="page"' : "";
      return `<a class="${cls}" href="${item.href}"${aria}>${escapeHtml(item.label)}</a>`;
    })
    .join("");
}

function renderLogoutForm(): string {
  return `<form class="logout-form" method="post" action="/logout">
      <button class="btn secondary logout" type="submit">Abmelden</button>
    </form>`;
}

export function renderAppHeader(options?: LayoutNavOptions): string {
  if (!options?.user) {
    return `<div class="header-bar">
      <h1>Frei &amp; Fritz — Buchung</h1>
    </div>`;
  }
  const pills = renderNavPills(options.user, options.path);
  return `<div class="header-bar">
      <h1>Frei &amp; Fritz — Buchung</h1>
      <nav class="header-nav" aria-label="Hauptnavigation">${pills}</nav>
      ${renderLogoutForm()}
    </div>`;
}

/** @deprecated Nutze layout() mit LayoutNavOptions; bleibt für Tests exportiert. */
export function adminNav(user?: AdminUser, path = "/"): string {
  if (!user) return "";
  return renderNavPills(user, path);
}

export function layout(
  title: string,
  body: string,
  nav?: LayoutNavOptions | string,
): string {
  const headerInner =
    typeof nav === "string"
      ? `<div class="header-bar"><h1>Frei &amp; Fritz — Buchung</h1>${nav ? `<nav class="header-nav" aria-label="Hauptnavigation">${nav}</nav>` : ""}</div>`
      : renderAppHeader(nav);
  return `<!DOCTYPE html>
<html lang="de">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${escapeHtml(title)} — Frei &amp; Fritz Buchung</title>
  <style>${baseStyles}</style>
</head>
<body>
  <header>
    <div class="shell">${headerInner}</div>
  </header>
  <main>${body}</main>
  <p class="privacy-note" style="max-width:1120px;margin:0 auto 1rem;padding:0 1rem">Admin-Aktionen werden sicherheitsrelevant protokolliert.</p>
</body>
</html>`;
}