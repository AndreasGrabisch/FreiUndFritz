export function escapeHtml(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

const baseStyles = `
:root { --bg:#f4f6f8; --card:#fff; --text:#1a1a1a; --muted:#5c6570; --accent:#1e6b52; --danger:#b42318; --border:#dde3ea; }
* { box-sizing: border-box; }
body { margin:0; font-family: system-ui, -apple-system, Segoe UI, Roboto, sans-serif; background:var(--bg); color:var(--text); line-height:1.45; }
header { background:var(--card); border-bottom:1px solid var(--border); padding:.75rem 1rem; }
header .wrap { max-width:960px; margin:0 auto; display:flex; align-items:center; justify-content:space-between; gap:1rem; }
header h1 { font-size:1.1rem; margin:0; font-weight:600; }
nav a { color:var(--accent); text-decoration:none; margin-left:.75rem; font-size:.95rem; }
main { max-width:960px; margin:0 auto; padding:1rem; }
.card { background:var(--card); border:1px solid var(--border); border-radius:10px; padding:1rem 1.1rem; margin-bottom:1rem; }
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
input[type=text], input[type=email], input[type=date], input[type=password] { width:100%; padding:.5rem .6rem; border:1px solid var(--border); border-radius:8px; font-size:1rem; }
.flash { padding:.65rem .8rem; border-radius:8px; margin-bottom:1rem; }
.flash.ok { background:#e8f5ef; color:#0d4d36; }
.flash.err { background:#fdecec; color:#8a1f17; }
.flash.info { background:#eef3fa; color:#264066; }
table { width:100%; border-collapse: collapse; font-size:.95rem; }
th, td { text-align:left; padding:.45rem .35rem; border-bottom:1px solid var(--border); }
.cal { display:grid; grid-template-columns: repeat(7, 1fr); gap:4px; }
.cal .dow { font-size:.75rem; color:var(--muted); text-align:center; }
.cal .day { min-height:2.4rem; border:1px solid var(--border); border-radius:6px; padding:2px 4px; font-size:.85rem; background:#fff; }
.cal .day.busy { background:#d4ece3; border-color:#9fd4bf; }
.cal .day.out { opacity:.35; }
.badge { display:inline-block; padding:.15rem .45rem; border-radius:999px; font-size:.75rem; font-weight:600; }
.badge.ok { background:#d4ece3; color:#0d4d36; }
.badge.err { background:#fde0de; color:#8a1f17; }
.badge.pending { background:#fff3cd; color:#7a5b00; }
@media (max-width: 600px) { nav a { margin-left:.5rem; font-size:.85rem; } }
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
</body>
</html>`;
}

export function adminNav(extra?: string): string {
  return `
    <a href="/">Kalender</a>
    <a href="/buchungen/neu">Neue Buchung</a>
    <a href="/schnell-pin">5-Min-PIN</a>
    <a href="/admin/unifi">UniFi</a>
  ${extra ? extra : ""}
    <form method="post" action="/logout" style="display:inline;margin-left:.75rem">
      <button class="btn secondary" type="submit" style="padding:.35rem .7rem">Abmelden</button>
    </form>`;
}