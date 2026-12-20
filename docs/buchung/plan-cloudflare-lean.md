# Plan A: Lean-Buchungstool auf Cloudflare

Stand: Dezember 2026. Gemeinsamer Zuschnitt: [README](README.md).

Ziel: Admins buchen das Apartment tageweise. Nach der Bestätigung entsteht automatisch ein UniFi-PIN von 15:00 bis 11:00. Die Mail geht über Resend. Es gibt keinen eigenen Server und kein Gerät im Haus.

## Architektur

```
Admin-Browser
    │  HTTPS
    ▼
buchen.frei-und-fritz.de
    │
Cloudflare Access          nur Admin-Bereich
    │
Worker
    ├── D1                 Buchungen, Admins, Sync-Status
    ├── Cron               Aufräumen und fehlgeschlagene UniFi-Aufrufe
    ├── UniFi Access API   gw-frei.frei-und-fritz.de:12445
    └── Resend             PIN-Mail
```

Cloudflare hostet die App. Die UniFi-Konsole im Haus steuert weiter die Tür.

## Stack

| Schicht | Wahl |
|---|---|
| Laufzeit | Cloudflare Worker, TypeScript |
| Oberfläche | serverseitige HTML-Seiten, wenig JavaScript |
| Daten | D1 |
| Zeitplan | Cron Trigger, mindestens täglich nach 11:00 |
| Admin-Login | Cloudflare Access, Free bis 50 Nutzer |
| Mail | Resend Free |
| Secrets | Worker Secrets: UniFi-Token, Resend-Key, PIN-Schlüssel |
| DNS / HTTPS der Buchungsseite | Cloudflare |

Workers Free reicht für diesen Umfang, solange Resend die Mails verschickt und das Admin-Login über Cloudflare Access läuft. Workers Paid ist dafür nicht nötig.

## Seiten in v1

| Seite | Wer | Inhalt |
|---|---|---|
| `/` | Admin | Monatskalender, belegte Tage |
| `/buchungen/neu` | Admin | Name, E-Mail, Anreise, Abreise |
| `/buchungen/:id` | Admin | Status, PIN erneut senden, ändern, stornieren |
| `/anfrage` | später öffentlich | Anfrage ohne PIN |
| `/anfragen` | später Admin | bestätigen oder ablehnen |

Gast-Mails enthalten Zeitraum, Türhinweis und PIN. Die Buchungsseite selbst bleibt in v1 admin-geschützt.

## Datenmodell

**booking**

| Feld | Bedeutung |
|---|---|
| id | interne ID |
| guest_name, guest_email | buchende Person |
| arrival_date, departure_date | Kalendertage |
| starts_at, ends_at | 15:00 Anreise bis 11:00 Abreise, `Europe/Berlin` |
| status | `confirmed`, später auch `pending`, `cancelled` |
| unifi_visitor_id | ID des UniFi-Besuchers |
| pin_ciphertext | PIN verschlüsselt |
| sync_status | `ok`, `pending`, `error` |
| created_by | Admin |

**admin** kann entfallen, wenn Cloudflare Access die erlaubten E-Mails führt.

Regeln:

- Abreise muss nach der Anreise liegen.
- Zwei bestätigte Buchungen dürfen sich nicht überschneiden. Der Abreisetag bis 11:00 und die nächste Anreise ab 15:00 am selben Tag sind erlaubt.
- PIN entsteht nur bei `confirmed`.

## UniFi-Ablauf

Bei Bestätigung:

1. `POST /api/v1/developer/credentials/pin_codes`
2. `POST /api/v1/developer/visitors` mit `start_time`, `end_time`, Name, E-Mail, Tür
3. `PUT /api/v1/developer/visitors/:id/pin_codes`
4. PIN speichern und Mail senden

Bei Änderung: Besucherzeitraum per `PUT` anpassen.

Bei Storno: `DELETE /api/v1/developer/visitors/:id`

Der Leser prüft das Zeitfenster selbst. Schon vergebene PINs bleiben gültig, auch wenn der Worker kurz ausfällt. Neue PINs und Stornos brauchen die erreichbare Konsole.

Token-Rechte: `edit:visitor`, `view:credential`, `view:space`. `edit:space` nur falls später Remote Open kommt.

## Vorbedingungen

Diese Punkte vor dem Bau prüfen bzw. einrichten:

1. **Zertifikat Port 12445.** Worker prüfen TLS streng. Das aktuelle Zertifikat `unifi.local` reicht nicht. Ein öffentlich gültiges Zertifikat für `gw-frei.frei-und-fritz.de` auf Port 12445 hochladen, ab UniFi Access 2.2.10. Danach Access neu starten.
2. **DNS.** `frei-und-fritz.de` liegt derzeit bei Strato. Für die Worker-Subdomain muss die Domain oder die Subdomain über Cloudflare laufen. Die bestehende Website kann auf Strato bleiben, wenn die DNS-Einträge übernommen werden.
3. **Cloudflare-Konto** und Worker.
4. **Resend-Konto**, Domain verifizieren, SPF und DKIM setzen. Absender z. B. `buchung@frei-und-fritz.de`.
5. **Neuer UniFi-Token** mit den drei Rechten oben.
6. **Cloudflare Access** für den Admin-Bereich, erlaubte Admin-Mails eintragen.

Workers haben keine feste Ausgangs-IP. Port 12445 bleibt deshalb per Token geschützt und sollte zusätzlich ein gültiges Zertifikat tragen.

## Umsetzungsschritte

1. Vorbedingungen 1–6 erledigen. Mit einem Testaufruf Türen lesen.
2. Worker-Projekt, D1-Schema, Access vor dem Admin-Bereich.
3. Kalender und Buchung anlegen, Überschneidung serverseitig sperren.
4. UniFi-Client: PIN, Besucher, Zuweisen, Löschen, Wiederholung bei Fehler.
5. Resend-Mails: Bestätigung, Änderung, Storno.
6. Cron: abgelaufene Besucher löschen, `sync_status = error` erneut versuchen.
7. Testbuchung mit kurzem Fenster, PIN am G3 Flex prüfen, Storno prüfen.
8. Anny abschalten, alten Token löschen.

## Kosten

| Posten | Plan | Kosten |
|---|---|---|
| Cloudflare Workers, D1, Cron, Access | Free | 0 € |
| Resend | Free | 0 € |
| Domain | bestehend bei Strato | unverändert |
| UniFi | bestehend | 0 € extra |

Laufend im Start: **0 €**, solange die Free-Kontingente reichen. Resend Free: 3.000 Mails/Monat, 100/Tag.

## Risiken

| Risiko | Gegenmaßnahme |
|---|---|
| Worker lehnt UniFi-Zertifikat ab | gültiges Zertifikat auf Port 12445 |
| UniFi nicht erreichbar | Buchung speichern, `sync_status = error`, Cron wiederholt |
| Mail kommt nicht an | Resend-Log prüfen, SPF/DKIM, PIN in der Admin-Ansicht erneut senden |
| Token liegt offen | nur als Worker Secret, eigener Token, Anny-Token nach Umschnitt löschen |
| Doppelbuchung | Überschneidung in derselben D1-Transaktion prüfen |

## Nicht in v1

Zahlung, mehrere Türen, Remote Open, öffentliche Sofortbuchung, Bewohnerkonten, Kalender-Abo.
