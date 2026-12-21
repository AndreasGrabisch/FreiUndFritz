import type { Booking } from "../db.ts";
import type { QuickPin } from "../quick-pins.ts";
import {
  quickPinDisplayStatus,
  type QuickPinDisplayStatus,
} from "../quick-pin-service.ts";
import { formatDateDE, formatBerlinTimeRange, formatBerlinDateTime } from "../dates.ts";
import { escapeHtml, layout } from "./layout.ts";
import type { AdminUser } from "../admin-users.ts";
import type { AuditLogRow, ChainVerifyResult } from "../audit.ts";
import { mailConfigured, type MailResult } from "../email.ts";
import type { Env } from "../env.ts";
import type { UnifiDoor } from "../unifi/types.ts";

const MONTHS_DE = [
  "Januar", "Februar", "März", "April", "Mai", "Juni",
  "Juli", "August", "September", "Oktober", "November", "Dezember",
];

function syncBadge(status: string): string {
  const cls = status === "ok" ? "ok" : status === "error" ? "err" : "pending";
  return `<span class="badge ${cls}">${escapeHtml(status)}</span>`;
}

export function renderLogin(next: string, error?: string): string {
  const flash = error
    ? `<div class="flash err">${escapeHtml(error)}</div>`
    : "";
  const body = `${flash}
  <div class="card">
    <h2>Admin-Anmeldung</h2>
    <p class="muted">Nur wenn ENABLE_PASSWORD_LOGIN=true (lokale Entwicklung).</p>
    <form method="post" action="/login" class="form-grid">
      <input type="hidden" name="next" value="${escapeHtml(next)}">
      <div>
        <label for="email">Admin-E-Mail</label>
        <input id="email" name="email" type="email" autocomplete="username" required placeholder="admin-a@example.invalid">
      </div>
      <div>
        <label for="password">Passwort</label>
        <input id="password" name="password" type="password" autocomplete="current-password" required>
      </div>
      <button class="btn" type="submit">Anmelden</button>
    </form>
  </div>`;
  return layout("Anmelden", body);
}

export function renderCalendar(
  year: number,
  month: number,
  bookings: Booking[],
  list: Booking[],
  env: Env,
  user: AdminUser,
): string {
  const busyDays = new Set<string>();
  for (const b of bookings) {
    const start = new Date(`${b.arrival_date}T12:00:00Z`);
    const end = new Date(`${b.departure_date}T12:00:00Z`);
    let d = b.arrival_date;
    while (d < b.departure_date) {
      busyDays.add(d);
      const [y, mo, da] = d.split("-").map(Number) as [number, number, number];
      const next = new Date(Date.UTC(y, mo - 1, da + 1));
      d = next.toISOString().slice(0, 10);
    }
  }

  const first = new Date(year, month - 1, 1);
  const startDow = (first.getDay() + 6) % 7;
  const daysInMonth = new Date(year, month, 0).getDate();
  const prevM = month === 1 ? 12 : month - 1;
  const prevY = month === 1 ? year - 1 : year;
  const nextM = month === 12 ? 1 : month + 1;
  const nextY = month === 12 ? year + 1 : year;

  let cells = "";
  for (let i = 0; i < startDow; i++) cells += `<div class="day out"></div>`;
  for (let day = 1; day <= daysInMonth; day++) {
    const ymd = `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
    const busy = busyDays.has(ymd) ? " busy" : "";
    cells += `<div class="day${busy}">${day}</div>`;
  }

  const rows = list
    .map(
      (b) => `<tr>
      <td><a href="/buchungen/${escapeHtml(b.id)}">${escapeHtml(formatDateDE(b.arrival_date))} – ${escapeHtml(formatDateDE(b.departure_date))}</a></td>
      <td>${escapeHtml(b.guest_name)}</td>
      <td>${syncBadge(b.sync_status)}</td>
    </tr>`,
    )
    .join("");

  const mailNote = mailConfigured(env)
    ? `<p class="muted">E-Mail über Resend aktiv.</p>`
    : `<p class="muted">E-Mail deaktiviert (kein Resend konfiguriert).</p>`;

  const body = `
  ${mailNote}
  <div class="card">
    <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:.5rem">
      <h2>${MONTHS_DE[month - 1]} ${year}</h2>
      <div>
        <a class="btn secondary" href="/?y=${prevY}&m=${prevM}">←</a>
        <a class="btn secondary" href="/?y=${nextY}&m=${nextM}">→</a>
      </div>
    </div>
    <div class="cal" style="margin-top:.75rem">
      ${["Mo", "Di", "Mi", "Do", "Fr", "Sa", "So"].map((d) => `<div class="dow">${d}</div>`).join("")}
      ${cells}
    </div>
  </div>
  <div class="card">
    <h2>Kommende Buchungen</h2>
    <table>
      <thead><tr><th>Zeitraum</th><th>Gast</th><th>Sync</th></tr></thead>
      <tbody>${rows || '<tr><td colspan="3" class="muted">Keine Buchungen</td></tr>'}</tbody>
    </table>
  </div>`;

  return layout("Kalender", body, { user, path: "/" });
}

export function renderNewBooking(
  flash?: { type: string; msg: string },
  user?: AdminUser,
): string {
  const f = flash
    ? `<div class="flash ${flash.type}">${escapeHtml(flash.msg)}</div>`
    : "";
  const body = `${f}
  <div class="card">
    <h2>Neue Buchung</h2>
    <form method="post" action="/buchungen/neu" class="form-grid">
      <div>
        <label for="guest_name">Name</label>
        <input id="guest_name" name="guest_name" type="text" required>
      </div>
      <div>
        <label for="guest_email">E-Mail</label>
        <input id="guest_email" name="guest_email" type="email" required>
      </div>
      <div>
        <label for="arrival_date">Anreisetag</label>
        <input id="arrival_date" name="arrival_date" type="date" required>
      </div>
      <div>
        <label for="departure_date">Abreisetag</label>
        <input id="departure_date" name="departure_date" type="date" required>
      </div>
      <p class="muted">Check-in 15:00, Check-out 11:00 (Europe/Berlin).</p>
      <button class="btn" type="submit">Buchung anlegen</button>
    </form>
  </div>`;
  return layout("Neue Buchung", body, { user, path: "/buchungen/neu" });
}

export function renderBookingDetail(
  booking: Booking,
  pin: string | null,
  mail: MailResult | null,
  flash?: { type: string; msg: string },
  user?: AdminUser,
): string {
  const f = flash
    ? `<div class="flash ${flash.type}">${escapeHtml(flash.msg)}</div>`
    : "";
  const mailLine = mail
    ? `<p class="muted">${escapeHtml(mail.detail)}</p>`
    : "";
  const body = `${f}
  <div class="card">
    <h2>Buchung ${escapeHtml(formatDateDE(booking.arrival_date))} – ${escapeHtml(formatDateDE(booking.departure_date))}</h2>
    <p>Status: <strong>${escapeHtml(booking.status)}</strong> · Sync: ${syncBadge(booking.sync_status)}</p>
    ${booking.last_error ? `<div class="flash err">${escapeHtml(booking.last_error)}</div>` : ""}
    <p><strong>Gast:</strong> ${escapeHtml(booking.guest_name)} &lt;${escapeHtml(booking.guest_email)}&gt;</p>
    <p><strong>PIN:</strong> ${pin ? escapeHtml(pin) : '<span class="muted">—</span>'}</p>
    ${mailLine}
    <p class="muted">UniFi-Besucher: ${booking.unifi_visitor_id ? escapeHtml(booking.unifi_visitor_id) : "—"}</p>
  </div>
  <div class="card">
    <h2>Aktionen</h2>
    <form method="post" action="/buchungen/${escapeHtml(booking.id)}/resend-mail" style="margin-bottom:.5rem">
      <button class="btn secondary" type="submit">Mail erneut senden</button>
    </form>
    ${booking.sync_status === "error" ? `
    <form method="post" action="/buchungen/${escapeHtml(booking.id)}/retry-sync" style="margin-bottom:.5rem">
      <button class="btn" type="submit">UniFi-Sync erneut</button>
    </form>` : ""}
    <h3>Zeitraum ändern</h3>
    <form method="post" action="/buchungen/${escapeHtml(booking.id)}/update-dates" class="form-grid">
      <div>
        <label>Anreise</label>
        <input name="arrival_date" type="date" value="${escapeHtml(booking.arrival_date)}" required>
      </div>
      <div>
        <label>Abreise</label>
        <input name="departure_date" type="date" value="${escapeHtml(booking.departure_date)}" required>
      </div>
      <button class="btn secondary" type="submit">Speichern &amp; sync</button>
    </form>
    <h3>Gast ändern</h3>
    <form method="post" action="/buchungen/${escapeHtml(booking.id)}/update-guest" class="form-grid">
      <div>
        <label>Name</label>
        <input name="guest_name" type="text" value="${escapeHtml(booking.guest_name)}" required>
      </div>
      <div>
        <label>E-Mail</label>
        <input name="guest_email" type="email" value="${escapeHtml(booking.guest_email)}" required>
      </div>
      <button class="btn secondary" type="submit">Speichern &amp; sync</button>
    </form>
    ${booking.status === "confirmed" ? `
    <form method="post" action="/buchungen/${escapeHtml(booking.id)}/cancel" onsubmit="return confirm('Wirklich stornieren?');" style="margin-top:1rem">
      <button class="btn danger" type="submit">Stornieren</button>
    </form>` : ""}
  </div>`;
  return layout("Buchung", body, { user, path: `/buchungen/${booking.id}` });
}

function quickPinStatusBadge(status: QuickPinDisplayStatus): string {
  const cls =
    status === "aktiv" ? "ok" : status === "widerrufen" ? "err" : "pending";
  return `<span class="badge ${cls}">${escapeHtml(status)}</span>`;
}

function renderQuickPinBlock(
  id: string,
  label: string,
  pin: string | null,
  startsAt: number,
  expiresAt: number,
  displayStatus: QuickPinDisplayStatus,
  showRevoke: boolean,
): string {
  const pinBlock =
    pin != null
      ? `<div class="pin-code" id="pin-${escapeHtml(id)}">${escapeHtml(pin)}</div>
      <div class="pin-actions">
        <button type="button" class="btn secondary" data-copy-pin="${escapeHtml(pin)}">Kopieren</button>
      </div>`
      : `<p class="muted">PIN nicht verfügbar (widerrufen).</p>`;
  const revoke = showRevoke
    ? `<form method="post" action="/schnell-pin/${escapeHtml(id)}/revoke" style="margin-top:.75rem" onsubmit="return confirm('PIN sofort widerrufen?');">
        <button class="btn danger block" type="submit">Sofort widerrufen</button>
      </form>`
    : "";
  return `
    <p class="muted">${escapeHtml(label)} · ${escapeHtml(formatBerlinTimeRange(startsAt, expiresAt))}</p>
    <p>Status: ${quickPinStatusBadge(displayStatus)}</p>
    ${pinBlock}
    ${revoke}`;
}

export function renderQuickPinPage(
  recent: Array<{ pin: QuickPin; plainPin: string | null }>,
  flash?: { type: string; msg: string },
  highlightId?: string,
  user?: AdminUser,
): string {
  const f = flash
    ? `<div class="flash ${flash.type}">${escapeHtml(flash.msg)}</div>`
    : "";
  const nowUnix = Math.floor(Date.now() / 1000);

  let highlight = "";
  if (highlightId) {
    const row = recent.find((r) => r.pin.id === highlightId);
    if (row) {
      const st = quickPinDisplayStatus(row.pin, nowUnix);
      highlight = `<div class="card">
        <h2>Aktuelle Kurzzeit-PIN</h2>
        ${renderQuickPinBlock(
          row.pin.id,
          row.pin.label,
          row.plainPin,
          row.pin.starts_at,
          row.pin.expires_at,
          st,
          st === "aktiv",
        )}
      </div>`;
    }
  }

  const items = recent
    .map(({ pin, plainPin }) => {
      const st = quickPinDisplayStatus(pin, nowUnix);
      const showPin = pin.status !== "revoked";
      return `<div class="quick-item">
        <h3>${escapeHtml(pin.label)}</h3>
        <p class="muted">${escapeHtml(formatBerlinDateTime(pin.starts_at))} · ${quickPinStatusBadge(st)}</p>
        ${showPin && plainPin ? `<p class="pin-code" style="font-size:1.5rem;margin:.5rem 0">${escapeHtml(plainPin)}</p>
          <p class="muted">${escapeHtml(formatBerlinTimeRange(pin.starts_at, pin.expires_at))}</p>
          <button type="button" class="btn secondary" data-copy-pin="${escapeHtml(plainPin)}">Kopieren</button>` : ""}
        ${st === "aktiv" ? `<form method="post" action="/schnell-pin/${escapeHtml(pin.id)}/revoke" style="margin-top:.5rem" onsubmit="return confirm('PIN widerrufen?');">
          <button class="btn danger" type="submit">Sofort widerrufen</button>
        </form>` : ""}
      </div>`;
    })
    .join("");

  const body = `${f}
  ${highlight}
  <div class="card">
    <h2>5-Minuten-PIN</h2>
    <p class="muted">Erzeugt einen UniFi-Zugangscode für genau 5 Minuten ab jetzt (${escapeHtml(formatBerlinTimeRange(nowUnix, nowUnix + 300))}). Beeinflusst keine Buchungen.</p>
    <form method="post" action="/schnell-pin" class="form-grid">
      <div>
        <label for="label">Notiz (optional)</label>
        <input id="label" name="label" type="text" placeholder="Handwerker / Paket" value="Kurzzeit-PIN">
      </div>
      <button class="btn block" type="submit">5-Minuten-PIN erzeugen</button>
    </form>
  </div>
  <div class="card">
    <h2>Letzte Kurzzeit-PINs</h2>
    <div class="quick-list">${items || '<p class="muted">Noch keine Kurzzeit-PINs.</p>'}</div>
  </div>
  <script>
  document.querySelectorAll("[data-copy-pin]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const pin = btn.getAttribute("data-copy-pin") || "";
      try {
        await navigator.clipboard.writeText(pin);
        const prev = btn.textContent;
        btn.textContent = "Kopiert";
        setTimeout(() => { btn.textContent = prev; }, 1500);
      } catch {
        alert("Kopieren fehlgeschlagen");
      }
    });
  });
  </script>`;

  return layout("5-Min-PIN", body, { user, path: "/schnell-pin" });
}

export function renderUnifiDiagnose(
  doors: UnifiDoor[] | null,
  error: string | null,
  mode: string,
  user?: AdminUser,
): string {
  const err = error ? `<div class="flash err">${escapeHtml(error)}</div>` : "";
  const list =
    doors && doors.length
      ? `<table><thead><tr><th>Name</th><th>ID (UNIFI_DOOR_ID)</th></tr></thead><tbody>${doors
          .map(
            (d) =>
              `<tr><td>${escapeHtml(d.name ?? "—")}</td><td><code>${escapeHtml(d.id)}</code></td></tr>`,
          )
          .join("")}</tbody></table>`
      : `<p class="muted">Keine Türen geladen.</p>`;
  const body = `${err}
  <div class="card">
    <p><a href="/">← Zurück zum Kalender</a></p>
    <h2>UniFi-Diagnose</h2>
    <p class="muted">Modus: <strong>${escapeHtml(mode)}</strong> · Endpoint: <code>GET /api/v1/developer/doors</code></p>
    ${list}
  </div>`;
  return layout("UniFi", body, { user, path: "/admin/unifi" });
}

export function renderAdminUsersPage(
  users: AdminUser[],
  current: AdminUser,
  flash?: { type: string; msg: string },
): string {
  const f = flash ? `<div class="flash ${flash.type}">${escapeHtml(flash.msg)}</div>` : "";
  const rows = users
    .map((u) => {
      const roleForm = `<form method="post" action="/admin/admins/${escapeHtml(u.id)}/role" style="display:flex;gap:.35rem;flex-wrap:wrap">
        <select name="role">
          <option value="super_admin" ${u.role === "super_admin" ? "selected" : ""}>super_admin</option>
          <option value="admin" ${u.role === "admin" ? "selected" : ""}>admin</option>
          <option value="door_helper" ${u.role === "door_helper" ? "selected" : ""}>door_helper</option>
        </select>
        <button class="btn secondary" type="submit">Rolle</button>
      </form>`;
      const toggle =
        u.status === "disabled"
          ? `<form method="post" action="/admin/admins/${escapeHtml(u.id)}/enable"><button class="btn secondary" type="submit">Reaktivieren</button></form>`
          : `<form method="post" action="/admin/admins/${escapeHtml(u.id)}/disable" onsubmit="return confirm('Admin sperren?');"><button class="btn danger" type="submit">Sperren</button></form>`;
      return `<tr>
        <td>${escapeHtml(u.email)}</td>
        <td>${escapeHtml(u.role)}</td>
        <td>${escapeHtml(u.status)}</td>
        <td>${roleForm}</td>
        <td>${u.id === current.id ? '<span class="muted">Sie</span>' : toggle}</td>
      </tr>`;
    })
    .join("");

  const mobileItems = users
    .map((u) => {
      const roleFormMobile = `<form method="post" action="/admin/admins/${escapeHtml(u.id)}/role" class="role-form">
        <label>Rolle ändern</label>
        <select name="role">
          <option value="super_admin" ${u.role === "super_admin" ? "selected" : ""}>super_admin</option>
          <option value="admin" ${u.role === "admin" ? "selected" : ""}>admin</option>
          <option value="door_helper" ${u.role === "door_helper" ? "selected" : ""}>door_helper</option>
        </select>
        <button class="btn secondary" type="submit">Rolle speichern</button>
      </form>`;
      const toggleMobile =
        u.status === "disabled"
          ? `<form method="post" action="/admin/admins/${escapeHtml(u.id)}/enable"><button class="btn secondary block" type="submit">Reaktivieren</button></form>`
          : `<form method="post" action="/admin/admins/${escapeHtml(u.id)}/disable" onsubmit="return confirm('Admin sperren?');"><button class="btn danger block" type="submit">Sperren</button></form>`;
      return `<div class="admin-mobile-item">
        <dl>
          <dt>E-Mail</dt><dd>${escapeHtml(u.email)}</dd>
          <dt>Rolle</dt><dd>${escapeHtml(u.role)}</dd>
          <dt>Status</dt><dd>${escapeHtml(u.status)}</dd>
        </dl>
        ${roleFormMobile}
        ${u.id === current.id ? '<p class="muted" style="margin:.5rem 0 0">Sie</p>' : toggleMobile}
      </div>`;
    })
    .join("");

  const body = `${f}
  <div class="card">
    <p><a href="/">← Zurück</a> · <a href="/admin/audit">Audit</a></p>
    <h2>Admin-Benutzer</h2>
    <div class="table-scroll admin-table-desktop"><table>
      <thead><tr><th>E-Mail</th><th>Rolle</th><th>Status</th><th>Rolle ändern</th><th>Sperre</th></tr></thead>
      <tbody>${rows}</tbody>
    </table></div>
    <div class="admin-mobile-list">${mobileItems}</div>
  </div>
  <div class="card">
    <h2>Neuen Admin einladen</h2>
    <form method="post" action="/admin/admins" class="form-grid">
      <div>
        <label for="email">E-Mail</label>
        <input id="email" name="email" type="email" required placeholder="admin-b@example.invalid">
      </div>
      <div>
        <label for="role">Rolle</label>
        <select id="role" name="role">
          <option value="admin">admin</option>
          <option value="door_helper">door_helper</option>
          <option value="super_admin">super_admin</option>
        </select>
      </div>
      <button class="btn" type="submit">Anlegen</button>
    </form>
  </div>`;
  return layout("Admins", body, { user: current, path: "/admin/admins" });
}

export function renderAuditPage(
  rows: AuditLogRow[],
  total: number,
  page: number,
  filters: {
    from?: string;
    to?: string;
    action?: string;
    actorEmail?: string;
    result?: string;
  },
  chain: ChainVerifyResult,
  user: AdminUser,
): string {
  const pageSize = 50;
  const pages = Math.max(1, Math.ceil(total / pageSize));
  const qs = (p: number) => {
    const sp = new URLSearchParams();
    if (filters.from) sp.set("from", filters.from);
    if (filters.to) sp.set("to", filters.to);
    if (filters.action) sp.set("action", filters.action);
    if (filters.actorEmail) sp.set("actor", filters.actorEmail);
    if (filters.result) sp.set("result", filters.result);
    sp.set("page", String(p));
    return sp.toString();
  };
  const chainBadge = chain.ok
    ? `<span class="badge ok">Hash-Kette OK (${chain.checked})</span>`
    : `<span class="badge err">${escapeHtml(chain.message)}</span>`;

  const exportLinks =
    user.role === "super_admin"
      ? `<div class="toolbar">
      <a class="btn secondary" href="/admin/audit/export?format=csv&${escapeHtml(qs(1))}">CSV-Export</a>
      <a class="btn secondary" href="/admin/audit/export?format=json&${escapeHtml(qs(1))}">JSON-Export</a>
    </div>`
      : "";

  const tableRows = rows
    .map(
      (r) => `<tr>
      <td>${escapeHtml(r.occurred_at)}</td>
      <td>${escapeHtml(r.actor_email)}</td>
      <td>${escapeHtml(r.action)}</td>
      <td>${escapeHtml(r.result)}</td>
      <td>${escapeHtml(r.target_type ?? "")}${r.target_id ? ` / ${escapeHtml(r.target_id)}` : ""}</td>
    </tr>`,
    )
    .join("");

  const mobileAudit = rows
    .map(
      (r) => `<div class="admin-mobile-item">
      <dl>
        <dt>Zeit</dt><dd>${escapeHtml(r.occurred_at)}</dd>
        <dt>Actor</dt><dd>${escapeHtml(r.actor_email)}</dd>
        <dt>Aktion</dt><dd>${escapeHtml(r.action)}</dd>
        <dt>Ergebnis</dt><dd>${escapeHtml(r.result)}</dd>
        <dt>Ziel</dt><dd>${escapeHtml(r.target_type ?? "—")}${r.target_id ? ` / ${escapeHtml(r.target_id)}` : ""}</dd>
      </dl>
    </div>`,
    )
    .join("");

  const body = `
  <div class="card">
    <p><a href="/">← Zurück</a>${user.role === "super_admin" ? ' · <a href="/admin/admins">Admins</a>' : ""}</p>
    <h2>Audit-Log</h2>
    <p>${chainBadge}</p>
    ${exportLinks}
    <form method="get" action="/admin/audit" class="filter-grid">
      <div>
        <label>Von (ISO)</label>
        <input name="from" type="text" value="${escapeHtml(filters.from ?? "")}" placeholder="2026-01-01T00:00:00.000Z">
      </div>
      <div>
        <label>Bis (ISO)</label>
        <input name="to" type="text" value="${escapeHtml(filters.to ?? "")}">
      </div>
      <div>
        <label>Aktion</label>
        <input name="action" type="text" value="${escapeHtml(filters.action ?? "")}">
      </div>
      <div>
        <label>E-Mail</label>
        <input name="actor" type="text" value="${escapeHtml(filters.actorEmail ?? "")}">
      </div>
      <div>
        <label>Ergebnis</label>
        <select name="result">
          <option value="">alle</option>
          <option value="ok" ${filters.result === "ok" ? "selected" : ""}>ok</option>
          <option value="denied" ${filters.result === "denied" ? "selected" : ""}>denied</option>
          <option value="error" ${filters.result === "error" ? "selected" : ""}>error</option>
        </select>
      </div>
      <div style="align-self:end"><button class="btn secondary" type="submit">Filtern</button></div>
    </form>
    <div class="table-scroll admin-table-desktop"><table>
      <thead><tr><th>Zeit (UTC)</th><th>Actor</th><th>Aktion</th><th>Ergebnis</th><th>Ziel</th></tr></thead>
      <tbody>${tableRows || '<tr><td colspan="5" class="muted">Keine Einträge</td></tr>'}</tbody>
    </table></div>
    <div class="admin-mobile-list">${mobileAudit || '<p class="muted">Keine Einträge</p>'}</div>
    <p class="muted">Seite ${page} / ${pages} (${total} Einträge)</p>
    <div>
      ${page > 1 ? `<a class="btn secondary" href="/admin/audit?${escapeHtml(qs(page - 1))}">← Zurück</a> ` : ""}
      ${page < pages ? `<a class="btn secondary" href="/admin/audit?${escapeHtml(qs(page + 1))}">Weiter →</a>` : ""}
    </div>
  </div>`;
  return layout("Audit", body, { user, path: "/admin/audit" });
}