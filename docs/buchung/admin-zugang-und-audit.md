# Multi-Admin-Zugang & Audit-Log — Konzept

Stand: Dezember 2026. Bezug auf den PoC unter `buchung/` (Worker, D1, serverseitiges HTML).

Ziel: Mehrere Admins können das Raumbuchungstool sicher nutzen, jede sicherheitsrelevante Aktion ist einer Person zuordenbar, und das Protokoll ist manipulationsschwer. Dieses Dokument ist **reine Planung** — kein Produktivcode.

---

## 1. Ist-Stand & Risiken im aktuellen PoC

### 1.1 Authentifizierung heute

| Mechanismus | Implementierung (`buchung/src/auth.ts`, `router.ts`) | Bewertung |
|---|---|---|
| Geteiltes Passwort | `ADMIN_PASSWORD` + `POST /login`; Session-Cookie (HMAC, 14 Tage) | PoC-tauglich, nicht mehradminfähig |
| Cloudflare Access (optional) | `ALLOW_CF_ACCESS_HEADER=true` → Header `Cf-Access-Authenticated-User-Email` wird **ohne JWT-Prüfung** als Admin akzeptiert | Nur sicher, wenn **kein** direkter Worker-Zugriff möglich ist |
| Session-Fallback | `SESSION_SECRET \|\| ADMIN_PASSWORD` | Schwächt Trennung von Login- und Session-Geheimnis |

Nach erfolgreichem Passwort-Login wird die Session mit fester Identität `admin@local` erzeugt (`router.ts`). Feld `created_by` in Buchungen und Quick-PINs enthält damit **keine echte Person**, sondern einen Platzhalter.

`requireAdmin` priorisiert CF-Access-Header vor Cookie — sinnvoll hinter Access, aber der Header allein ist kein kryptografischer Beweis.

### 1.2 Warum geteiltes `ADMIN_PASSWORD` bei mehreren Admins scheitert

- **Keine persönliche Zuordnung:** Alle teilen ein Geheimnis; Audit über `created_by` ist wertlos (`admin@local`).
- **Kein gezielter Entzug:** Rotation oder Sperre eines einzelnen Admins erfordert Passwortwechsel für alle oder manuelles Aussperren aller.
- **Kein Missbrauchsnachweis:** Wer PIN angesehen, Storno ausgelöst oder `/schnell-pin` genutzt hat, ist nicht identifizierbar.
- **Lebenszyklus:** Eintritt/Austritt im Verein lässt sich nicht abbilden, ohne alle zu betreffen.

### 1.3 Risiko `ALLOW_CF_ACCESS_HEADER` ohne JWT-Verifikation

Aktuell (`identityFromCfAccess`):

1. Prüfung nur: Env-Flag `true` und Header `Cf-Access-Authenticated-User-Email` gesetzt.
2. **Keine** Validierung von `Cf-Access-Jwt-Assertion` (Signatur, `aud`, `iss`, `exp`).

**Angriffsszenario:** Ist der Worker unter `*.workers.dev` oder einer Route **ohne** Cloudflare Access erreichbar, kann ein Client den Header spoofen und als beliebige E-Mail gelten — voller Admin-Zugriff inkl. PIN-Anzeige, UniFi-Sync und 5-Min-PIN.

**Gegenmaßnahmen (Pflicht in Produktion):**

- Eigene Subdomain (z. B. `buchen.frei-und-fritz.de`) **ausschließlich** hinter Cloudflare Access.
- `workers.dev`-Route deaktivieren oder nicht veröffentlichen.
- Im Worker: JWT aus `Cf-Access-Jwt-Assertion` gegen team-spezifische JWKS prüfen (`aud` = Access-Application-Audience, `iss` = Team-Domain).
- Header-Trust (`ALLOW_CF_ACCESS_HEADER`) nur als Dev-Hilfe; Produktion: **nur** nach erfolgreicher JWT-Prüfung Identität aus Token/`Cf-Access-Authenticated-User-Email` übernehmen.

### 1.4 Fehlende Bausteine

- Keine Tabelle `admin_users` — Rollen, Sperre, Einladungen unmöglich.
- Kein `audit_log` — nur implizite Spuren (`bookings.created_by`, `quick_pins.created_by`), keine Login-/PIN-/Admin-Ereignisse.
- Keine Rechte-Matrix — jeder authentifizierte Admin darf alles (Kalender, Storno, `/schnell-pin`, `/admin/unifi`).

---

## 2. Sicheres Multi-Admin-Zugangssystem

### 2.1 Empfehlung (Cloudflare-Lean, 0 € bis 50 Nutzer im Free-Plan)

**Kern:** Cloudflare Access vor der Buchungs-App + **kryptografische JWT-Verifikation im Worker** + **`admin_users` in D1** für Rollen und Sperre + geteiltes Passwort **abschalten**.

| Schicht | Maßnahme |
|---|---|
| Edge | Access-Policy: erlaubte Identitäten (E-Mail-Einmalcode, Passkey, optional IdP). Kein anonymes Durchkommen. |
| Worker | JWT prüfen → E-Mail → Eintrag in `admin_users` (aktiv, Rolle) → Request bearbeiten. |
| Session | Kurzlebige App-Session optional (Cookie nur nach Access), oder bei jedem Request nur JWT (einfacher, etwas mehr JWKS-Last). Empfehlung: **Hybrid** — nach Access-JWT einmalig internes Session-Cookie (14 Tage wie heute), `sub` = echte Admin-E-Mail, Secret nur `SESSION_SECRET`. |
| Passwort-Login | Produktion: Route `/login` deaktivieren oder mit Feature-Flag nur lokal (`npm run dev`). |
| workers.dev | Abschalten. |

**Ablauf (vereinfacht):**

```
Browser → Access (Login) → Worker
              │
              ├─ Cf-Access-Jwt-Assertion validieren (JWKS)
              ├─ admin_users: E-Mail aktiv? Rolle?
              ├─ audit_log: auth.login.ok
              └─ geschützte Route
```

**Einladen neuer Admins:**

1. Super-Admin trägt E-Mail in Cloudflare Access (oder Gruppe) ein.
2. Super-Admin legt in `/admin/admins` Datensatz an (`admin_users`, Rolle `admin`).
3. Erstes Login erzeugt keinen automatischen Super-Admin (Schutz vor „erster Login gewinnt“).

### 2.2 Alternative: Eigene Passkeys / Magic-Links in D1

| | Cloudflare Access (Empfehlung) | Eigene WebAuthn + Magic-Link |
|---|---|---|
| Implementierung | Wenig Code (JWT + JWKS), Policy im Dashboard | Passkey-Registrierung, Challenge-Store, Mail-Versand, Recovery |
| Sicherheit | Von Cloudflare gepflegt (MFA, Bot-Schutz) | Volle Kontrolle, höhere Fehlerfläche |
| Kosten | 0 € (≤50 Nutzer) | 0 € + Resend für Magic-Links |
| Admin-Liste | Access **und** D1 (`admin_users`) nötig | Nur D1 |
| Abhängigkeit | Cloudflare-Konto | Keine Access-Policy |

**Fazit:** Für einen Vereins-PoC mit ohnehin geplantem Access (`plan-cloudflare-lean.md`) ist **Access + JWT im Worker** der beste Aufwand/Nutzen. Eigene Passkeys erst prüfen, wenn Access nicht gewünscht ist oder Spezialrollen ohne Cloudflare-Account nötig sind.

### 2.3 Admin-Lebenszyklus

| Aktion | Verhalten |
|---|---|
| Einladen | E-Mail in Access + Zeile `admin_users` (`status=invited` → `active` beim ersten Login) |
| Rolle ändern | `super_admin` nur durch `super_admin`; Audit `admin.role_changed` |
| Sperren | `status=disabled` — Worker lehnt ab trotz gültigem Access-JWT (**fail-closed**) |
| Löschen | **Niemals** hard-delete — Historie in `audit_log` und `bookings.created_by` bleibt referenzierbar |
| Letzter Super-Admin | Operationen, die die letzte `super_admin`-Rolle entfernen oder sperren, werden abgelehnt |
| Logout | `POST /logout` + Audit `auth.logout`; Access-Session ggf. über Dashboard/„Application Session“-Timeout |
| Session-Dauer | App-Cookie max. 14 Tage (wie PoC) oder kürzer (z. B. 8 h) — Entscheidung für Andi |

---

## 3. Rollen- & Rechtekonzept

Schlanke Rollen, keine feingranularen CRUD-Rechte pro Buchungsfeld.

### 3.1 Rollen

| Rolle | Zweck |
|---|---|
| `super_admin` | Vollzugriff inkl. Admin-Verwaltung, Audit-Export, UniFi-Diagnose |
| `admin` | Buchungen, Gäste-PIN, Mail, `/schnell-pin` — **kein** Admin-/Audit-Export |
| `door_helper` (optional) | Nur `/schnell-pin` (5-Min-PIN) + eigenes Logout — für Notfall ohne Kalenderzugriff |

### 3.2 Rechte-Matrix (Routen / Aktionen)

| Ressource | `super_admin` | `admin` | `door_helper` |
|---|:---:|:---:|:---:|
| `GET /` Kalender | ✓ | ✓ | — |
| `GET/POST /buchungen/neu` | ✓ | ✓ | — |
| `GET /buchungen/:id` | ✓ | ✓ | — |
| Gast-PIN in UI anzeigen | ✓ | ✓ | — |
| `POST …/resend-mail` | ✓ | ✓ | — |
| `POST …/update-dates`, `update-guest` | ✓ | ✓ | — |
| `POST …/cancel` | ✓ | ✓ | — |
| `POST …/retry-sync` | ✓ | ✓ | — |
| `GET/POST /schnell-pin`, revoke | ✓ | ✓ | ✓ |
| `GET /admin/unifi` | ✓ | ✓* | — |
| `/admin/admins` (CRUD Rollen/Sperre) | ✓ | — | — |
| `GET /admin/audit` (+ Export) | ✓ | lesen† | — |

\* Optional einschränken, wenn Diagnose als „technisch sensibel“ gilt.  
† Optional nur eigene Aktionen — Standard: alle Einträge lesbar für Transparenz im Verein.

**Durchsetzung:** Nach `requireAdmin` → `resolveAdminUser(db, email)` → `requirePermission(role, action)`.

---

## 4. Vollständiges & manipulationssicheres Audit-Log

### 4.1 Prinzipien

- **Append-only:** Kein `UPDATE`/`DELETE` auf `audit_log` im App-Code (nur Cron-Retention mit expliziter Policy).
- **Keine Geheimnisse im Log:** Keine Klartext-PINs, Passwörter, Session-Tokens, `UNIFI_ACCESS_TOKEN`, Resend-Keys, vollständige JWTs.
- **Jede sicherheitsrelevante Aktion** mit `actor_admin_id`, Ergebnis (`ok` / `denied` / `error`), kontextbezogenem `target_*`.
- **Request-Kontext:** gekürzte IP (`ip_hash` oder /24-Anonymisierung), gekürzter `User-Agent`.

### 4.2 Ereignis-Katalog

| `action` | Wann | `target_type` / `target_id` | Hinweise |
|---|---|---|---|
| `auth.login.ok` | Erfolgreicher Admin-Zugang | `session` / — | Quelle: `cf-access` oder (dev) `password` |
| `auth.login.denied` | JWT ungültig, User disabled, keine Rolle | `session` / — | Kein Passwort im metadata |
| `auth.logout` | `POST /logout` | `session` / — | |
| `booking.create` | Buchung angelegt | `booking` / `id` | Gastname OK, **keine** PIN |
| `booking.update_dates` | Daten geändert | `booking` / `id` | metadata: alte/neue Daten |
| `booking.update_guest` | Gastdaten | `booking` / `id` | |
| `booking.cancel` | Storno | `booking` / `id` | |
| `booking.sync_retry` | UniFi-Retry | `booking` / `id` | Ergebnis `sync_status` |
| `booking.mail_resend` | PIN-Mail erneut | `booking` / `id` | **Nicht** loggen, dass PIN Inhalt X war |
| `pin.view` | Admin öffnet Detail mit PIN-Anzeige | `booking` oder `quick_pin` | Nur „PIN angezeigt“, nie Wert |
| `quick_pin.create` | 5-Min-PIN erzeugt | `quick_pin` / `id` | Label OK |
| `quick_pin.revoke` | Widerruf | `quick_pin` / `id` | |
| `unifi.diagnose` | `GET /admin/unifi` | `system` / — | Tür-IDs OK, keine Tokens |
| `admin.create` | Neuer Admin-Datensatz | `admin_user` / `id` | E-Mail |
| `admin.role_change` | Rolle geändert | `admin_user` / `id` | alt/neu in metadata |
| `admin.disable` | Gesperrt | `admin_user` / `id` | |
| `admin.enable` | Reaktiviert | `admin_user` / `id` | |
| `audit.export` | CSV/JSON-Export | `audit` / — | Umfang (Zeitraum) in metadata |

Fehlgeschlagene Versuche (z. B. Storno ohne Recht, doppelter Quick-PIN-Spam): `result=denied` mit gleicher `action`-Familie.

### 4.3 D1-Datenmodell (SQL-Entwurf)

Migration `0003_admin_audit.sql` (noch nicht anwenden — nur Plan):

```sql
-- Admin-Stammdaten (kein Passwort-Feld)
CREATE TABLE IF NOT EXISTS admin_users (
  id TEXT PRIMARY KEY NOT NULL,
  email TEXT NOT NULL UNIQUE COLLATE NOCASE,
  display_name TEXT,
  role TEXT NOT NULL CHECK (role IN ('super_admin', 'admin', 'door_helper')),
  status TEXT NOT NULL CHECK (status IN ('invited', 'active', 'disabled')),
  created_at TEXT NOT NULL,
  created_by_admin_id TEXT REFERENCES admin_users(id),
  updated_at TEXT NOT NULL,
  disabled_at TEXT,
  disabled_by_admin_id TEXT REFERENCES admin_users(id),
  notes TEXT
);

CREATE INDEX IF NOT EXISTS idx_admin_users_email ON admin_users (email);
CREATE INDEX IF NOT EXISTS idx_admin_users_status ON admin_users (status);

-- Append-only Audit
CREATE TABLE IF NOT EXISTS audit_log (
  id TEXT PRIMARY KEY NOT NULL,
  occurred_at TEXT NOT NULL,
  actor_admin_id TEXT REFERENCES admin_users(id),
  actor_email TEXT NOT NULL,
  action TEXT NOT NULL,
  target_type TEXT,
  target_id TEXT,
  result TEXT NOT NULL CHECK (result IN ('ok', 'denied', 'error')),
  metadata_json TEXT,
  ip_hash TEXT,
  user_agent_short TEXT,
  prev_hash TEXT,
  entry_hash TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_audit_occurred ON audit_log (occurred_at DESC);
CREATE INDEX IF NOT EXISTS idx_audit_actor ON audit_log (actor_admin_id, occurred_at DESC);
CREATE INDEX IF NOT EXISTS idx_audit_action ON audit_log (action, occurred_at DESC);
```

**Hash-Chain (optional, empfohlen):**

- Vor Insert: letzte Zeile `ORDER BY occurred_at DESC, id DESC LIMIT 1` → `prev_hash = entry_hash`.
- `entry_hash = SHA-256(prev_hash || canonical_json(row_without_entry_hash))`.
- Cron-Job kann Stichproben prüfen; Manipulation in D1 wird erkennbar, ersetzt aber **kein** externes Backup/WORM.

**Bootstrap:** Erster `super_admin` per Migration-Seed (E-Mail `admin-a@example.invalid`) oder Wrangler-One-Shot — nicht per öffentlicher Self-Signup.

### 4.4 Fail-closed vs. Best-effort beim Audit-Write

| Aktionstyp | Bei Audit-Insert-Fehler |
|---|---|
| Kritisch: `quick_pin.create`, `admin.*`, `booking.cancel` | **Fail-closed** — Aktion abbrechen, Fehlerseite, kein UniFi-Side-Effect ohne Log |
| Lesen/Diagnose | Best-effort — Seite anzeigen, Fehler nur `console.error` + optional Alert |
| `auth.login.ok` | Fail-closed — ohne Audit kein Session-Start (verhindert unsichtbare Logins) |

Transaktionen: Wo D1 Transaktionen für Buchung+Audit genutzt werden können, beides in einer TX.

### 4.5 Sichtbarkeit & Alarmierung

- **UI:** `GET /admin/audit` — Tabelle, Filter (Zeitraum, `action`, `actor_email`, `result`), Pagination (50/Seite), Mobile-tauglich wie bestehende HTML-Seiten.
- **Export:** Nur `super_admin`; eigener Audit-Eintrag `audit.export`.
- **E-Mail-Alerts (optional, Resend):** Konfigurierbare Liste `ALERT_EMAILS` — bei:
  - `admin.role_change` / `admin.create` mit Rolle ≥ `admin`
  - `auth.login.denied` Schwellwert (z. B. 5 in 15 Min pro IP-Hash)
  - `quick_pin.create` (Notfall-PIN)
  - Letzter Super-Admin fast gesperrt (abgelehnte Operation)

---

## 5. Datenschutz & DSGVO (Abstimmung Rechts-Radar)

| Thema | Vorschlag |
|---|---|
| Zweckbindung | IT-Sicherheit, Zutrittsnachweis, Nachvollziehbarkeit von Tür-/PIN-Aktionen im Vereinskontext |
| Rechtsgrundlage | Berechtigtes Interesse (Art. 6 Abs. 1 lit. f) + ggf. Vereinsatzung/Admin-Mandat — **offen: Bestätigung durch Rechts-Radar** |
| Datensparsamkeit | Keine vollen IPs (Hash oder /24), kein Volltext-User-Agent (max. 120 Zeichen), keine PINs |
| Betroffene | Nur Vereins-Admins (keine Gäste im Audit, außer Name/ID in Buchungs-Metadaten wo nötig) |
| Aufbewahrung | Gestaffelt per Cron (siehe unten) |
| Transparenz | Kurzhinweis auf Login-Seite / Admin-Einstellungen: „Aktionen werden protokolliert“ |
| Auskunft/Löschung | Admins werden nicht gelöscht (`disabled`); Audit nach Frist gelöscht — **offen: Ansprüche einzelner Admins** |
| Drittland | Cloudflare/Resend — AV-Vertrag / Standardvertragsklauseln — **offen** |

**Retention-Vorschlag (Cron, täglich):**

| Daten | Frist |
|---|---|
| `auth.login.denied`, Routinen `pin.view` | 90 Tage |
| Buchungs-/Mail-/Sync-Aktionen | 180 Tage |
| `quick_pin.*`, `admin.*`, `audit.export` | 365 Tage |
| Letzte Hash-Chain-Zeile vor Löschung archivieren (optional Export nach R2 — **nicht v1**) |

---

## 6. Umsetzungs-Roadmap & offene Entscheidungen

### 6.1 Phasen (einzeln shippbar)

**Phase 1 — Fundament (Sicherheit zuerst)**

1. Cloudflare Access auf Produktions-Hostname; `workers.dev` aus.
2. Modul `cf-access-jwt.ts`: JWKS-Cache, Signatur, `aud`/`iss`/`exp` aus Env (`CF_ACCESS_TEAM_DOMAIN`, `CF_ACCESS_AUD`).
3. Tabelle `admin_users` + Seed Super-Admin.
4. `requireAdmin`: JWT → User in DB → Rolle; Passwort-Login per Env `ENABLE_PASSWORD_LOGIN=false` (default Produktion).
5. `audit_log` + Hash-Chain; Audit bei Login/Logout und allen bestehenden `POST`-Mutations in `router.ts` / Services.
6. Fail-closed-Regeln für kritische Pfade.

**Phase 2 — Verwaltung & Transparenz**

1. `/admin/admins` — Liste, Einladen (E-Mail + Rolle), Sperren, Schutz letzter Super-Admin.
2. `/admin/audit` — Filter + Export.
3. Rechte-Matrix (`door_helper` optional).
4. Resend-Alerts für konfigurierte Ereignisse.
5. Retention-Cron erweitern (`runDailyMaintenance` oder eigener Trigger).

**Phase 3 — Feinschliff**

1. Session-Verkürzung, Idle-Timeout.
2. Externe Archivierung Audit (R2) falls Rechts-Radar wünscht.
3. Abgleich Access-Gruppe ↔ `admin_users` (Warnung wenn E-Mail in Access aber nicht in D1).

### 6.2 Entscheidungsliste für Andi

| # | Frage | Optionen / Default-Empfehlung |
|---|---|---|
| 1 | Primär-Auth | **A)** Cloudflare Access + JWT im Worker (empfohlen) **B)** Eigene Passkeys |
| 2 | Passwort-Login PoC | **Aus** in Produktion, **An** nur lokal |
| 3 | Rollen | `super_admin` + `admin` pflicht; `door_helper` ja/nein |
| 4 | `/admin/unifi` für `admin` | Offen lassen oder nur `super_admin` |
| 5 | Audit-Aufbewahrung | 90 / 180 / 365 Tage wie oben oder einheitlich |
| 6 | E-Mail bei `/schnell-pin` | Sofort ja/nein; Empfängerliste |
| 7 | Erster Super-Admin | Konkrete Vereins-E-Mail für Seed (nicht im Repo) |
| 8 | App-Session-Länge | 14 Tage beibehalten vs. 8 h / 1 Tag |

---

## 7. Referenz: Ist-Code (Kurz)

| Thema | Datei |
|---|---|
| Session, CF-Header, Passwort | `buchung/src/auth.ts` |
| Routen | `buchung/src/router.ts` |
| Env-Flags | `buchung/src/env.ts`, `wrangler.jsonc` (`ALLOW_CF_ACCESS_HEADER`) |
| D1 Schema | `buchung/migrations/0001_init.sql`, `0002_quick_pins.sql` |
| Tages-Cron | `buchung/src/cron.ts`, Trigger `15 11 * * *` UTC |
| Architektur-Zielbild | `docs/buchung/plan-cloudflare-lean.md` |

---

*Dokument-Autor: Cloud-Agent-Konzept-PR. Beispiel-E-Mails: `admin-a@example.invalid`, `admin-b@example.invalid`.*