# Dokumentation — FreiUndFritz

Software (Anny → Schloss) und Entscheidungsunterlagen für den Bewohnerverein (München, Postbaugenossenschaft).

## Projekt Zutritt (Bewohnerverein)

Maßgeblich für Beschluss, Pilot Apartment, Hausverwaltung:

| Datei | Inhalt |
|---|---|
| [zutritt-nuki/analyse-fluchtwege.md](zutritt-nuki/analyse-fluchtwege.md) | Brandschutz-Ausschnitte + Zugangsschema, Tür für Tür |
| [zutritt-nuki/projektplan.md](zutritt-nuki/projektplan.md) | Phasen, Kosten, Beschlussanträge (UniFi, v2.0) |
| [zutritt-nuki/kontext-gebaeude.md](zutritt-nuki/kontext-gebaeude.md) | Türen, Kellergang, VR, Baustelle |
| [zutritt-nuki/checkliste.md](zutritt-nuki/checkliste.md) | Vor Montage |
| [zutritt-nuki/mail-hausverwaltung.md](zutritt-nuki/mail-hausverwaltung.md) | Anfrage an HV / Genossenschaft |
| [zutritt-nuki/rechtliches.md](zutritt-nuki/rechtliches.md) | LStVG, Zuständigkeiten |
| [zutritt-nuki/technik-nuki-anny.md](zutritt-nuki/technik-nuki-anny.md) | Zylinder, Anny, 200er-Limit |
| [zutritt-nuki/systemvergleich-alternativen.md](zutritt-nuki/systemvergleich-alternativen.md) | KleverKey, Salto, … |

Ordner-Übersicht: [zutritt-nuki/README.md](zutritt-nuki/README.md)

## Nuki vs. UniFi / Postbau

Aktuelle Hardware- und Versicherungsfassung (nach Gröpke und UniFi-Diskussion):

| Datei | Inhalt |
|---|---|
| [nuki-vs-unifi.md](nuki-vs-unifi.md) | Entscheidungsgrundlage, Kosten, DIY, PoE |
| [gespraechsprotokoll-zutritt-nuki-unifi.md](gespraechsprotokoll-zutritt-nuki-unifi.md) | Gesprächsverlauf |
| [versicherung-nuki-unifi.md](versicherung-nuki-unifi.md) | Policen Genossenschaft vs. Verein, je Tür |
| [plan-zutritt-nuki-unifi.md](plan-zutritt-nuki-unifi.md) | Prüfplan Vorhaltung Postbau |
| [gespraechsprotokoll-groepke-2026-09-22.md](gespraechsprotokoll-groepke-2026-09-22.md) | Treffen Vorstand PostBG (22.09.2026), UniFi-Pilot |
| [antwort-groepke.md](antwort-groepke.md) | Entwurf Antwort an Jörg Gröpke |

Kopien unter `zutritt-nuki/` (Vergleich, Protokoll, Kurz-Versicherung) auf die Dateien in dieser Tabelle verweisen, wenn sie abweichen.

## Buchungstool statt Anny

Zwei Pläne für ein schlankes Buchungstool mit UniFi-PIN, ohne Zahlung:

| Datei | Inhalt |
|---|---|
| [buchung/README.md](buchung/README.md) | gemeinsamer Zuschnitt und Vergleich |
| [buchung/plan-cloudflare-lean.md](buchung/plan-cloudflare-lean.md) | Plan A: Cloudflare Workers, D1, Resend |
| [buchung/plan-bestehende-url.md](buchung/plan-bestehende-url.md) | Plan B: PHP auf dem bestehenden Strato-Hosting |

## Software

Siehe [README im Repository-Root](../README.md).
