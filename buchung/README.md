# Buchungstool (PoC) — Cloudflare Worker

Schlankes Admin-Buchungstool für eine Apartment-Tür (UniFi Access UA-G3-Flex). Spezifikation: [`docs/buchung/README.md`](../docs/buchung/README.md) und [`docs/buchung/plan-cloudflare-lean.md`](../docs/buchung/plan-cloudflare-lean.md).

## Voraussetzungen

- Node.js 20+
- Cloudflare-Konto mit Wrangler (`npx wrangler login`)

## Lokale Entwicklung

```bash
cd buchung
cp .dev.vars.example .dev.vars   # Secrets lokal füllen
npm install
npm run dev
```

Für lokale Tests ohne Gateway:

```bash
UNIFI_MODE=mock
```

in `.dev.vars` setzen (ist in `vitest` ohnehin der Standard).

### Tests & Typecheck

```bash
npm test
npm run typecheck
```

## Cloudflare-Ressourcen anlegen (einmalig)

```bash
cd buchung
npx wrangler d1 create frei-und-fritz-buchung
```

Die ausgegebene `database_id` in `wrangler.jsonc` unter `d1_databases[0].database_id` eintragen.

Lokale D1-Migration:

```bash
npx wrangler d1 migrations apply frei-und-fritz-buchung --local
```

Remote (vor Deploy):

```bash
npx wrangler d1 migrations apply frei-und-fritz-buchung --remote
```

## Secrets & Variablen

```bash
npx wrangler secret put ADMIN_PASSWORD
npx wrangler secret put SESSION_SECRET
npx wrangler secret put PIN_ENCRYPTION_KEY          # 64 Hex-Zeichen (32 Bytes)
npx wrangler secret put UNIFI_ACCESS_TOKEN
npx wrangler secret put UNIFI_DOOR_ID
# optional Mail:
npx wrangler secret put RESEND_API_KEY
npx wrangler secret put MAIL_FROM
```

Worker-Variablen in `wrangler.jsonc` (oder per Dashboard):

| Variable | Bedeutung |
|---|---|
| `UNIFI_MODE` | `container` (Standard), `direct`, `mock` |
| `UNIFI_BASE_URL` | z. B. `https://gw-frei.frei-und-fritz.de:12445` |
| `UNIFI_TLS_FINGERPRINT_SHA256` | SHA-256-Zertifikatsfingerprint für Container-Proxy |
| `ENABLE_PASSWORD_LOGIN` | `true` nur lokal/Tests; Produktion `false` (Cloudflare Access) |
| `CF_ACCESS_TEAM_DOMAIN` | Team-Domain für JWT-`iss` / JWKS |
| `CF_ACCESS_AUD` | Access Application Audience |
| `BOOTSTRAP_SUPER_ADMIN_EMAIL` | optional, idempotenter erster `super_admin` |
| `ALERT_EMAILS` | kommagetrennt; leer = keine Security-Mails |

Für den Container-Proxy zusätzlich im Container-Runtime (Wrangler Container-Env / Secret):

`UNIFI_TLS_FINGERPRINT_SHA256` — gleicher Wert wie im Worker.

## Deploy (nicht automatisch aus diesem Repo)

```bash
npm run deploy
```

Nach dem Deploy: `/admin/unifi` öffnen und `UNIFI_DOOR_ID` aus der Türenliste übernehmen.

## TLS / UniFi-Transport

| Modus | Verhalten |
|---|---|
| `mock` | In-Memory-API für Dev/Tests |
| `direct` | Worker `fetch()` direkt zum Gateway (nur mit öffentlich gültigem TLS-Zertifikat) |
| `container` | Worker → Durable-Object-Container (`container/proxy.mjs`) mit **SHA-256-Fingerprint-Pinning** |

Der Container lehnt abweichende Zertifikate hart ab (`checkServerIdentity`).

## Cron

`15 11 * * *` UTC — täglich nach 11:00 Europe/Berlin: abgelaufene UniFi-Besucher löschen, `sync_status = error` erneut versuchen.

## Routen (Admin)

- `/login` — Passwort-Login (nur wenn `ENABLE_PASSWORD_LOGIN=true`)
- `/admin/admins` — Admin-Verwaltung (`super_admin`)
- `/admin/audit` — Audit-Log (`super_admin`, `admin` lesend)
- `/` — Monatskalender
- `/buchungen/neu` — Buchung anlegen
- `/buchungen/:id` — Detail, Sync-Retry, Mail, Ändern, Storno
- `/admin/unifi` — Türen-Diagnose