import type { Booking } from "../db.ts";
import { formatDateDE } from "../dates.ts";
import { escapeHtml, layout, adminNav } from "./layout.ts";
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
    <p class="muted">Für den PoC auf workers.dev. Später optional über Cloudflare Access.</p>
    <form method="post" action="/login" class="form-grid">
      <input type="hidden" name="next" value="${escapeHtml(next)}">
      <div>
        <label for="password">Passwort</label>
        <input id="password" name="password" type="password" autocomplete="current-password" required>
      </div>
      <button class="btn" type="submit">Anmelden</button>
    </form>
  </div>`;
  return layout("Anmelden", body, "");
}

export function renderCalendar(
  year: number,
  month: number,
  bookings: Booking[],
  list: Booking[],
  env: Env,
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

  return layout("Kalender", body, adminNav());
}

export function renderNewBooking(flash?: { type: string; msg: string }): string {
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
  return layout("Neue Buchung", body, adminNav());
}

export function renderBookingDetail(
  booking: Booking,
  pin: string | null,
  mail: MailResult | null,
  flash?: { type: string; msg: string },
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
  return layout("Buchung", body.replace("</motion>\n  </div>", "</div>"), adminNav());
}

export function renderUnifiDiagnose(
  doors: UnifiDoor[] | null,
  error: string | null,
  mode: string,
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
    <h2>UniFi-Diagnose</h2>
    <p class="muted">Modus: <strong>${escapeHtml(mode)}</strong> · Endpoint: <code>GET /api/v1/developer/doors</code></p>
    ${list}
  </div>`;
  return layout("UniFi", body, adminNav());
}