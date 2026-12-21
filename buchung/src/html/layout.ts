import type { AdminUser } from "../admin-users.ts";
import { escapeHtml } from "./layout-core.ts";

export { escapeHtml } from "./layout-core.ts";

const baseStyles = `
:root { --bg:#f4f6f8; --card:#fff; --text:#1a1a1a; --muted:#5c6570; --accent:#1e6b52; --danger:#b42318; --border:#dde3ea; }
* { box-sizing: border-box; }
html, body { overflow-x:hidden; max-width:100%; }
body { margin:0; font-family: system-ui, -apple-system, Segoe UI, Roboto, sans-serif; background:var(--bg); color:var(--text); line-height:1.45; }
header { background:var(--card); border-bottom:1px solid var(--border); padding:.75rem 1rem; }
header .wrap { max-width:960px; margin:0 auto; display:flex; align-items:center; justify-content:space-between; gap:1rem; flex-wrap:wrap; }
header h1 { font-size:1.1rem; margin:0; font-weight:600; }
nav a { color:var(--accent); text-decoration:none; margin-left:.75rem; font-size:.95rem; white-space:nowrap; }
main { max-width:960px; margin:0 auto; padding:1rem; overflow-x:hidden; }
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
  nav a { margin-left:.45rem; font-size:.82rem; }
  .admin-table-desktop { display:none; }
  .admin-mobile-list { display:block; }
  .table-scroll { display:none; }
}
@media (min-width: 641px) {
  .admin-mobile-list { display:none; }
}
`;

export function layout(title: string, body: string, nav?: string): string {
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
    <div class="wrap">
      <h1>Frei &amp; Fritz — Buchung</h1>
      <nav>${nav ?? ""}</nav>
    </div>
  </header>
  <main>${body}</main>
  <p class="privacy-note" style="max-width:960px;margin:0 auto 1rem;padding:0 1rem">Admin-Aktionen werden sicherheitsrelevant protokolliert.</p>
</body>
</html>`;
}

export function adminNav(user?: AdminUser): string {
  if (!user) return "";
  const role = user.role;
  const links: string[] = [];
  if (role === "super_admin" || role === "admin") {
    links.push(`<a href="/">Kalender</a>`);
    links.push(`<a href="/buchungen/neu">Neue Buchung</a>`);
  }
  if (role === "super_admin" || role === "admin" || role === "door_helper") {
    links.push(`<a href="/schnell-pin">5-Min-PIN</a>`);
  }
  if (role === "super_admin" || role === "admin") {
    links.push(`<a href="/admin/unifi">UniFi</a>`);
    links.push(`<a href="/admin/audit">Audit</a>`);
  }
  if (role === "super_admin") {
    links.push(`<a href="/admin/admins">Admins</a>`);
  }
  return `
    ${links.join("")}
    <form method="post" action="/logout" style="display:inline;margin-left:.75rem">
      <button class="btn secondary" type="submit" style="padding:.35rem .7rem">Abmelden</button>
    </form>`;
}