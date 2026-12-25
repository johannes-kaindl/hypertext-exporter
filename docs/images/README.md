# Aufnahme-Vertrag — README-Bilder

Dieser Ordner hält die Bilder, die `README.md` und `README.de.md` einbetten. Diese Datei ist der **Vertrag**: welche Bilder es gibt, was jedes zeigen muss, in welcher Klasse es steht, und wie man sie reproduzierbar neu aufnimmt. `readme_lint.py` gleicht Vertrag, Dateien und Einbettungen ab.

## Status

**Stand 2026-12-25: drei Standbilder (aufgenommen 2026-11-24, Treiber `scripts/shots.ts`, Obsidian 1.15.1, Chrome 158) und der Clip aus clipwerk, `shots:check` grün.** Alle wurden angesehen. Offen: keines.

Die Texte der Befunde im Panel „Findings“ folgen der Sprache der Oberfläche (`findings.png` zeigt Englisch).

## Konventionen

Verbindlich ist der workspace-weite Bild-Standard in `_docs/readme/readme-spec.json` (`images`-Block). Kurzfassung:

| Klasse | Einbettung | Grenze |
|---|---|---|
| `hero-video` | `width="800"`, zentriert, direkt nach den Badges, zentrierte Unterschrift darunter | Querformat (H ≤ B) |
| `feature` | `width="820"` | H/B ≤ 1.6 |
| `detail` | Vorschaubild `width="380"`, verlinkt auf die Vollauflösung | keine Höhengrenze |

Aufnahme bei 1200 px Breite (Dichte 2, heruntergerechnet), Vorschaubilder 380 px unter `thumbs/`, Einbettung immer per `<img width>`. Budget: PNG ≤ 400 KB, Ordner-Summe ≤ 5120 KB. Alt-Texte beschreiben, was zu sehen ist.

## Die Bilder

| Datei | Klasse | referenziert von | muss zeigen |
|---|---|---|---|
| `hero-clip.webp` | hero-video | beide READMEs, nach den Badges, mit Unterschrift darunter | Der README-Clip aus clipwerk (`plugins/hypertext-exporter`, gebaut mit `bin/plugin-stueck hypertext-exporter`) aus der Sequenz `ordner-zu-seite` (§ Store listing; Aufnahme-Commit `e0800a1`, Hypertext Exporter 0.8.3, Obsidian 1.16.2; gegen 0.9.0 nachgemessen, gleiche Bilder): der Befehl in der Befehlspalette, die Meldung der gespeicherten Seite, dann die Seite im Browser mit der Suche nach `lemon` und dem geöffneten Rezept. Jede Handlung wird vorher angesagt. 1280 px breit, animiertes WebP. Nicht von `npm run shots` aufgenommen. |
| `recipe-in-note.png` | feature | beide READMEs, § Usage („The recipe“) | Die Einstiegsnotiz **im Quelltext-Modus** mit dem vollständigen Block `hypertext:` im Frontmatter (nicht als Eigenschaften-Feld), rechts das Panel `Export` mit dem Quellordner `Trail Notes`, `6 notes in this folder.` und dem Knopf `Export folder`. Die Statusleiste ist für die Aufnahme ausgeblendet (fremdes Sync-Symbol). |
| `findings.png` | detail | beide READMEs, § Usage („Ways into an export“) | Das Panel `Findings` nach einem Export des Fixtures: die Zusammenfassung `0 errors, 3 warnings, 2 notices` und alle fünf Befunde mit Schwere, Text, Code (`field.missing`, `link.outside`, `link.unresolved`, `output.size`, `media.remote-skipped`) und dem Sprung zur Notiz; zugeschnitten auf den letzten Befund, nicht bis zum Fensterrand. |
| `page-mobile.png` | detail | beide READMEs, § Usage („The recipe“) | Dieselbe Seite bei **390 Pixel** Breite (Gerätedichte 2, 780 × 1688): Suchzeile, Navigation und Einstiegsnotiz ohne waagerechtes Scrollen (der Treiber misst `scrollWidth` ≤ 390 und nimmt sonst nicht auf). |

## Store listing

Rohmaterial für den README-Clip und die Store-Bilder (gebaut in clipwerk, `plugins/hypertext-exporter/`). In die READMEs kommt daraus nur der fertige Clip, von Hand nach `hero-clip.webp` kopiert. Der Treiber ist `scripts/listing.ts` (Obsidian) mit `scripts/listing-seite.ts` (die exportierte Seite in headless Chrome), die Ausgabe liegt in `out/listing/` (nicht im Git): je Motiv ein PNG und eine JSON, dazu die Sequenz `ordner-zu-seite/`.

```bash
npm run build && npm run shots -- --setup
# Zweitinstanz mit eigenem Profil und Port, Lock (--exclusive focus), Arbeitsbaum committet
npm run listing -- --port <port> [--only ordner-zu-seite,vorher] [--chrome-port 9844]
npm run listing -- --list
```

Die Beispieldateien liegen in `fixture/listing/`: Ordner `Family Recipes` mit `Baking/` (mit Bild und gefaltetem Tipp) und `Dinner/` (mit Übersicht aus der Property `time`), erfunden und mit kurzen Zeilen. „lemon“ steht nur im Zitronenkuchen. Der Treiber legt den Inhalt des Staging-Vaults beiseite, kopiert das Beispiel hinein, stellt den Vault danach wieder her und wird rot, wenn er anders aussieht als vorher.

Zustand: Standard-Theme dunkel, Clip-Fenster 800 × 392 (Obsidian zeichnet die zwei Zeilen eines Rezepts untereinander, niedriger ragt die zweite heraus), Obsidian im Clip 110 % und im Dateibaum-Bild 150 % Zoom, die Seite über `prefers-color-scheme: dark`; Telefon 440 × 956. Die Seite am Telefon läuft ohne Skript, so zeigt sie die Dateien-App am iPhone (in Chrome nachgebildet, nicht WebKit). Jede Seite stammt aus der Datei, die derselbe Lauf unmittelbar davor exportiert hat, per `file://` geöffnet und unverändert.

Ein Motiv, dessen Element fehlt oder nicht sichtbar ist, ist rot und schreibt kein Bild.

| Motiv | muss zeigen | geprüft wird |
|---|---|---|
| `ergebnis`, `-mobil` | die Seite mit offenem Rezept `Lemon cake` | erste Zeile des Rezepts ganz im Fenster |
| `vorher`, `-mobil` | den Rezeptordner im Dateibaum, ohne Vault-Namen im Ausschnitt | alle Einträge sichtbar und ungekürzt; am Telefon steht unten der Vault-Name im Bild, die Ausschnitte in clipwerk enden darüber |
| `nachher`, `-mobil` | Titel und die zwei Gruppen, alle zu | beide Gruppen im Fenster, kein Bereich offen |
| `suche` | Suchwort `lemon`, `1 match`, offenes Rezept | genau ein Treffer; Suchfeld, Zahl, Titel und erster Absatz im Fenster |
| `bedienung-mobil` | ein am Titel geöffnetes Rezept | erste Zeile im Fenster |
| `kachel-tabelle`, `-mobil` | die Übersichtstabelle | Tabelle ganz im Fenster |
| `kachel-bild`, `-mobil` | das Bild im Rezept | Bild ganz im Fenster |
| `kachel-tipp`, `-mobil` | den gefalteten Tipp | Titel des Tipps ganz im Fenster |
| `ordner-zu-seite` (Sequenz) | Befehlspalette, Export, Meldung, dann die Seite im Browser mit der Suche | Meldung `Page saved`, Datei in diesem Lauf geschrieben, `0 errors, 0 warnings`; genau ein Treffer; alle Bilder gleich groß; Schrift im Clip ≥ 26 px |

`sequenz.json` trägt in `herkunft` die gemessene Zeit vom Klick bis zur Meldung (`wartezeit_ms`), die Stellen für die Ansagen (`stellen`, Bildpixel) und die Klicks (`klicks`, Anteile).

## UI-Strings, verbatim aus `src/vendor/kit-app/hypertext-exporter/strings.ts`

Ändern sich diese Strings, ändern sich die Bilder.

| Schlüssel | Text |
|---|---|
| `hub.tab.export` | Export |
| `hub.tab.findings` | Findings |
| `export.source.label` | Source folder |
| `export.count.many` | {0} notes in this folder. |
| `export.button` | Export folder |
| `findings.summary` | {0} errors, {1} warnings, {2} notices |
| `findings.severity.warning` | Warning |
| `findings.severity.info` | Notice |

## Reproduktion

```bash
npm run build && npm run shots -- --setup   # Staging-Vault hypertext-exporter-smoke aus dem Fixture bauen
npm run shots -- --list                      # diesen Vertrag anzeigen
npm run shots:check                          # gegen den Bild-Standard prüfen
```

Aufgenommen wird in einer Zweitinstanz (Port 9845) und in headless Chrome (Port 9844), beide mit Lock, über `tools/obsidian-cdp/messlauf.sh` mit `RUNNER=shots` und `SETUP_BEFEHL='npm run shots -- --setup'`; die vollständige Befehlszeile steht im Kopf von `scripts/shots.ts`. `--only <name>` nimmt ein Bild neu auf. Der Treiber startet Chrome selbst und beendet es am Ende; nach dem Lauf jedes Bild ansehen.

## Fixture

`fixture/notes/` hält erfundene, englische Wandernotizen (`Trail Notes/` mit `Routes/`, `Gear/` und einem Bild, dazu `Outside/Camp rules.md` außerhalb der Menge, damit ein Befund `link.outside` entsteht) und `fixture/obsidian/` die Vault-Konfiguration, die nur dieses Plugin aktiviert. Es kommen weder echte Namen noch Daten aus einem Projekt vor.

| Datei | Rolle |
|---|---|
| `lake.png` (unter `fixture/notes/Trail Notes/`) | Beilage des Fixtures (erzeugt, mit Rauschen, damit der Weißraum-Test nicht anschlägt), kein README-Bild; sie steht im Bild von `page-mobile.png`. |
| `lemon-cake.png` (unter `fixture/listing/notes/Family Recipes/`) | Beilage des Listing-Beispiels (erzeugt), kein README-Bild; sie steht im Rezept „Lemon cake“ der Store-Bilder. |
