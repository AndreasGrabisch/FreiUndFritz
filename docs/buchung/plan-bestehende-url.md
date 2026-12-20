# Plan B: Buchungstool auf der bestehenden frei-und-fritz.de-URL

Stand: Dezember 2026. Gemeinsamer Zuschnitt: [README](README.md).

Ziel: dieselbe Apartment-Buchung wie in Plan A, aber unter der vorhandenen Domain und auf dem vorhandenen Strato-Hosting. Kein Cloudflare, kein neuer VPS.

Vorgesehene Adresse: `https://frei-und-fritz.de/buchung/`

Die Website ist derzeit mit Basic Auth „im Aufbau“ geschützt. HTTPS und Let’s Encrypt sind für `frei-und-fritz.de` bereits aktiv. DNS und Mail liegen bei Strato (`rzone.de`).

## Architektur

```
Admin-Browser
    │  HTTPS
    ▼
https://frei-und-fritz.de/buchung/
    │
Strato-Hosting, Apache, PHP
    ├── MySQL oder SQLite außerhalb des Webroots
    ├── Cron oder Aufruf beim Seitenbesuch
    ├── UniFi Access API   gw-frei.frei-und-fritz.de:12445
    └── Strato-SMTP        vorhandenes Postfach
```

Die Vereinsseite bleibt. Die Buchung liegt in einem eigenen Verzeichnis.

## Stack

| Schicht | Wahl |
|---|---|
| Laufzeit | PHP 8, wie im Strato-Hosting üblich |
| Oberfläche | einfache PHP-Seiten |
| Daten | MySQL, falls im Paket enthalten; sonst SQLite außerhalb von `htdocs` |
| Zeitplan | Strato-Cron, täglich nach 11:00 |
| Admin-Login | PHP-Session, Passwort mit `password_hash` |
| Mail | SMTP über das bestehende Strato-Postfach |
| HTTPS | vorhandenes Let’s-Encrypt-Zertifikat der Domain |

PHP, cURL und MySQL sind bei Strato ab den Hosting-Paketen mit PHP üblich. Cron gibt es nicht in jedem Paket. Das konkrete Paket ist vor dem Bau zu prüfen.

## Seiten in v1

Gleicher fachlicher Umfang wie Plan A:

| Seite | Wer | Inhalt |
|---|---|---|
| `/buchung/` | Admin | Monatskalender |
| `/buchung/neu` | Admin | Name, E-Mail, Anreise, Abreise |
| `/buchung/buchung.php?id=` | Admin | Status, PIN erneut senden, ändern, stornieren |
| `/buchung/login` | Admin | Anmeldung |
| `/buchung/anfrage` | später öffentlich | Anfrage ohne PIN |

In v1 bleibt `/buchung/` hinter dem Admin-Login. Die Basic Auth der Baustellen-Seite darf die Buchung nicht dauerhaft ersetzen: Gäste und spätere Anfragen brauchen einen eigenen Zugangsweg. Für den Admin-Start kann Basic Auth zusätzlich davor bleiben.

## Datenmodell

Dieselben Felder und Regeln wie in Plan A:

- `booking` mit Name, E-Mail, Anreise, Abreise, 15:00–11:00, Status, UniFi-Besucher-ID, verschlüsseltem PIN, Sync-Status
- Abreise nach Anreise
- bestätigte Aufenthalte überschneiden sich nicht
- Check-out 11:00 und Check-in 15:00 am selben Tag sind erlaubt
- PIN nur bei `confirmed`

Zusätzlich Tabelle `admin` mit E-Mail und Passwort-Hash.

## UniFi-Ablauf

Gleich wie Plan A:

1. PIN erzeugen
2. Besucher mit Start, Ende und Tür anlegen
3. PIN zuweisen
4. Mail senden
5. Bei Storno Besucher löschen
6. Fehlgeschlagene Aufrufe speichern und erneut versuchen

PHP-cURL kann das selbstsignierte Zertifikat auf Port 12445 prüfen, wenn das UniFi-Zertifikat hinterlegt wird. Ein öffentlich gültiges Zertifikat auf Port 12445 bleibt die sauberere Variante, ist für PHP aber keine harte Voraussetzung wie bei Cloudflare Workers.

## Vorbedingungen

Ohne diese Prüfung ist Plan B nicht startklar:

1. **Paketinhalt im Strato-Login feststellen:** PHP-Version, cURL, MySQL, Cron.
2. **Ausgehender Zugriff auf Port 12445.** Vom Hosting aus `https://gw-frei.frei-und-fritz.de:12445/api/v1/developer/doors` mit Token testen. Viele Shared-Hostings erlauben ausgehend vor allem 443. Wenn 12445 blockiert ist, Plan B stoppen oder die Access-API zusätzlich über einen freigegebenen Port erreichbar machen.
3. **Cron.** Strato-Cron ist Best Effort und kann sich um Stunden verschieben. Fehlt Cron, räumt ein Aufruf beim Admin-Login abgelaufene Besucher auf. Für den PIN selbst bleibt das UniFi-Zeitfenster maßgeblich.
4. **Schreibbarer Ordner außerhalb des Webroots** für Konfiguration, SQLite falls nötig, und Logs.
5. **Postfach** für den Versand, z. B. `buchung@frei-und-fritz.de`, SMTP-Daten im Strato-Login.
6. **Neuer UniFi-Token** mit Besucher bearbeiten, PIN anzeigen, Standorte lesen.
7. **Basic Auth** so setzen, dass die Buchung später ohne Baustellenpasswort erreichbar sein kann.

Die ausgehenden IP-Adressen von Shared Hosting sind oft nicht fest. Eine UniFi-Firewall nur für eine Server-IP ist dann nicht möglich. Schutz bleibt der Token.

## Umsetzungsschritte

1. Vorbedingungen 1–7 prüfen. Ohne Port 12445 und ohne PHP/cURL nicht weiterbauen.
2. Verzeichnis `/buchung/`, Konfiguration außerhalb des Webroots, Admin-Login.
3. Kalender, Buchung anlegen, Überschneidung in der Datenbank sperren.
4. UniFi-Client mit cURL, Fehler speichern, Wiederholung.
5. SMTP-Mails: Bestätigung, Änderung, Storno.
6. Cron oder Login-Aufräumen nach 11:00.
7. Testbuchung, PIN am G3 Flex, Storno.
8. Anny abschalten, alten Token löschen.

## Kosten

| Posten | Kosten |
|---|---|
| Strato-Hosting | bestehend, kein neuer Server |
| Domain und HTTPS | bestehend |
| Mail über Strato-Postfach | bestehend, im Paketrahmen |
| UniFi | bestehend |

Laufend extra: **0 €**, sofern das vorhandene Paket PHP, Datenbank, Mail und möglichst Cron enthält. Fehlt Cron oder Port 12445, entstehen Support- oder Paketkosten, oder Plan B scheidet aus.

## Risiken

| Risiko | Gegenmaßnahme |
|---|---|
| Hosting blockiert Port 12445 | vor dem Bau testen; sonst Plan A |
| Kein Cron im Paket | Aufräumen beim Admin-Aufruf; PIN-Ende bleibt in UniFi |
| Cron bis zu Stunden zu spät | nur Aufräumen und Wiederholung, nicht die PIN-Gültigkeit |
| Datenbank oder Config im Webroot | außerhalb von `htdocs` ablegen |
| Basic Auth der ganzen Domain | Buchungspfad später getrennt freigeben |
| Shared Hosting, wechselnde Ausgangs-IP | Token schützen, Zertifikat der API im Blick behalten |
| PHP-Fehler nach Strato-Update | kleine App, wenige Abhängigkeiten, Testbuchung nach Updates |

## Nicht in v1

Zahlung, mehrere Türen, Remote Open, öffentliche Sofortbuchung, Bewohnerkonten, Kalender-Abo.

## Abgrenzung zu Plan A

Plan B nutzt die bestehende URL und das bestehende Hosting. Er hängt an Paketfunktionen, die noch nicht geprüft sind, vor allem Cron und Port 12445.

Plan A braucht diese Strato-Funktionen nicht, dafür Cloudflare-DNS, ein gültiges API-Zertifikat und Resend.
