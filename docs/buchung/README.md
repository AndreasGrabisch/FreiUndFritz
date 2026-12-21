# Buchungstool für UniFi Door Access

Zwei Umsetzungspläne für ein schlankes Buchungstool. Es ersetzt Anny für **eine Tür**, ohne Zahlung. Stand: Dezember 2026.

| Plan | Datei | Kurz |
|---|---|---|
| A — lean mit Cloudflare | [plan-cloudflare-lean.md](plan-cloudflare-lean.md) | Worker, D1, Cron, Resend. Kein eigener Server. |
| B — bestehende URL | [plan-bestehende-url.md](plan-bestehende-url.md) | PHP auf dem vorhandenen Strato-Hosting von `frei-und-fritz.de`. |
| Multi-Admin & Audit (Konzept) | [admin-zugang-und-audit.md](admin-zugang-und-audit.md) | Cloudflare Access + JWT, Rollen, D1-Audit-Log — Planung für den PoC unter `buchung/`. |

Beide Pläne nutzen dieselbe Fachlogik. Unterschiedlich sind Hosting, Sprache und die Vorprüfungen.

## Gemeinsamer Zuschnitt

| Punkt | Festlegung |
|---|---|
| Tür | eine Tür, Leser **UA-G3-Flex** (PIN möglich) |
| Gateway | `https://gw-frei.frei-und-fritz.de:12445` |
| Buchung | tagesweise, Apartment |
| Check-in / Check-out | **15:00** bis **11:00**, Zeitzone `Europe/Berlin` |
| PIN | gilt durchgehend von Check-in bis Check-out |
| Wer bucht zuerst | nur Admins |
| Später | Bewohner und Öffentlichkeit stellen Anfragen; PIN erst nach Admin-Bestätigung |
| Gastdaten | Name und E-Mail |
| Zahlung | nicht in v1 |
| Bestand | keine laufenden Buchungen, Kalender startet leer |
| Anny | wird ersetzt |

## Gemeinsamer Ablauf

1. Admin legt einen Aufenthalt an: Name, E-Mail, Anreisetag, Abreisetag.
2. Das System lehnt Überschneidungen ab.
3. UniFi erhält einen Besucher mit PIN, nur für diese Tür, von 15:00 am Anreisetag bis 11:00 am Abreisetag.
4. Die buchende Person bekommt eine Mail mit Zeitraum und PIN.
5. Änderung oder Storno passt den UniFi-Besucher an oder löscht ihn und schickt eine Mail.
6. Nach dem Check-out wird der abgelaufene Besucher aufgeräumt.
7. Schlägt UniFi fehl, bleibt die Buchung gespeichert und der Zugang wird erneut versucht.

Später kommt der Status `pending` dazu. Eine Anfrage erzeugt erst nach Bestätigung einen PIN.

## UniFi

Der vorhandene Token `Anny` reicht für den Gast-PIN:

| Recht | Stand |
|---|---|
| Besucher | Bearbeiten |
| Anmeldeinformationen | Anzeigen |
| Standorte | Bearbeiten |

Für den Wechsel einen **neuen Token** nur für das Buchungstool anlegen. Den Anny-Token erst nach dem Umschnitt löschen. Token nicht ins Repo und nicht in den Chat legen.

Die Access-API antwortet öffentlich auf Port 12445. Das Zertifikat dort ist derzeit selbstsigniert (`unifi.local`).

## Empfehlung

Plan A, wenn kein Gerät im Haus steht und kein eigener Server gepflegt werden soll.

Plan B, wenn die Buchung unter der bestehenden Domain und dem bestehenden Hosting laufen soll. Vor dem Bau müssen PHP, Datenbank, Cron und der ausgehende Zugriff auf Port 12445 im Strato-Paket geprüft werden.
