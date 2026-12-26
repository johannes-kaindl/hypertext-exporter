# Hypertext Exporter

Exportiert einen Ordner mit Markdown-Notizen als eine eigenständige HTML-Seite: aufklappbar, durchsuchbar, aus deinen Notizen gebaut und nie von einem Modell geschrieben.

[![License: AGPL-3.0](https://img.shields.io/badge/License-AGPL--3.0-blue.svg)](https://github.com/johannes-kaindl/hypertext-exporter/blob/main/LICENSE) [![Doku: CC BY-SA 4.0](https://img.shields.io/badge/docs-CC%20BY--SA%204.0-lightgrey.svg)](https://github.com/johannes-kaindl/hypertext-exporter/blob/main/LICENSE-DOCS) [![Release](https://img.shields.io/github/v/release/johannes-kaindl/hypertext-exporter?label=release)](https://github.com/johannes-kaindl/hypertext-exporter/releases) [![Platform: Desktop + Mobile](https://img.shields.io/badge/Platform-Desktop%20%2B%20Mobile-blue.svg)](https://github.com/johannes-kaindl/hypertext-exporter/blob/main/manifest.json)

> [🇬🇧 English](https://github.com/johannes-kaindl/hypertext-exporter/blob/main/README.md) · 🇩🇪 Deutsch
>
> **Hinweis:** Diese Übersetzung folgt der englischen README. Bei Abweichungen gilt die englische Fassung.

<p align="center"><img src="https://raw.githubusercontent.com/johannes-kaindl/hypertext-exporter/main/docs/images/hero-clip.webp" width="800" alt="Ein Befehl in Obsidian exportiert den Ordner „Family Recipes“ und meldet die gespeicherte Seite. Im Browser lässt die Suche nach „lemon“ einen Treffer übrig und öffnet das Rezept „Lemon cake“."></p>

<p align="center">Ein Befehl exportiert den Rezeptordner als HTML-Seite; im Browser öffnet die Suche das passende Rezept. Der Export dauerte bei diesem kleinen Beispiel 1,4 s. Die Pausen sind zum Lesen geschnitten, das Öffnen der Datei ist nicht gezeigt.</p>

## Features

- **Die Notizen bleiben die Quelle.** Die Seite ist ein Erzeugnis: dieselben Notizen in derselben Umgebung ergeben dieselbe Datei, Byte für Byte. Keine Uhrzeit, kein Zufallswert, kein Benutzerpfad darin.
- **Eine Datei, die für sich steht.** Stil, Bilder, Ton, Film und das eine Skript sind eingebettet; beim Öffnen wird nichts aus dem Netz geladen.
- **Klappt auf wie deine Notizen.** Callouts mit `-` oder `+` falten wie geschrieben; jede Notiz ist ein Block, der sich per Klick öffnet; eine Bauanleitung kann auch die Abschnitte der Einstiegsnotiz falten.
- **Suche, die aufklappt, was sie findet.** Tippe ins Suchfeld: Blöcke ohne die Wörter verschwinden, Blöcke mit ihnen öffnen sich und die Wörter sind hervorgehoben. `Escape` stellt alles wieder her.
- **Übersichten aus dem Frontmatter.** Eine Tabelle mit einer Zeile je Notiz aus den Feldern, die du nennst; eine Zusatzzeile unter jedem Titel.
- **Reihenfolge und Gruppen bestimmst du.** Nach Name, nach Zahlenpräfix, nach erster Erwähnung in der Einstiegsnotiz, nach einem Feld oder gruppiert nach ein oder zwei Feldern.
- **Befunde statt Schweigen.** Jeder Link, der nicht bleiben konnte, jede Datei, die sich nicht einbetten ließ, und jeder Block, der leer blieb, steht in einer Liste, mit Code und einer Meldung in der Sprache der Oberfläche.
- **Prüfbefehl und Kommandozeile.** *HTML-Export prüfen* baut die Seite neu und vergleicht sie Byte für Byte; ein Skript kann einen Export starten und die Antwort lesen.
- **Sicher gebaut.** Text aus einer Notiz wird in der Seite nicht zu Programm; drei Schichten sagen warum (siehe [Funktionsweise](#funktionsweise)).

## Voraussetzungen

- **Obsidian 1.16.2** oder neuer.
- Desktop und Handy. Das Plugin ist nicht desktop-only und nutzt kein Node-Modul; der Export ist an einem iPhone gemessen (was die Seite dort kann, steht unter [Bekannte Grenzen](#bekannte-grenzen)). Android ist nicht gemessen.
- Ein Browser, um das Ergebnis zu öffnen. Die Seite lässt sich auch ohne ihr Skript lesen, die Suche braucht es.
- Das Obsidian-Fenster muss sichtbar bleiben, solange ein Export läuft (siehe [Bekannte Grenzen](#bekannte-grenzen)).

## Installation

**Community-Plugin-Liste (empfohlen):** *Einstellungen* → *Community-Plugins* → *Durchsuchen* → nach **„Hypertext Exporter“** suchen → installieren und aktivieren.

**Manuell:** `main.js`, `manifest.json` und `styles.css` aus einem [Release](https://github.com/johannes-kaindl/hypertext-exporter/releases) nach `<vault>/.obsidian/plugins/hypertext-exporter/` kopieren und unter *Community-Plugins* aktivieren.

**BRAT:** im Plugin BRAT *Add beta plugin* wählen und `johannes-kaindl/hypertext-exporter` eintragen.

**Aus dem Quelltext:** Repository klonen, `npm install && npm run build` ausführen und dieselben drei Dateien (`main.js`, `manifest.json`, `styles.css`) in denselben Ordner kopieren.

## Verwendung

### Eine erste Seite machen

1. Lege die Notizen eines Ordners zusammen; nenne die Einstiegsnotiz wie den Ordner (`Trail Notes/Trail Notes.md`) oder lass das Plugin die erste Notiz wählen.
2. Öffne die Einstiegsnotiz und führe **Export-Bauanleitung einfügen** aus. Das fügt einen Block `hypertext:` ins Frontmatter ein.
3. Führe **Aktuelle Notiz als HTML-Seite exportieren** aus. Eine Meldung nennt den Ort der Seite, und der Reiter **Befunde** zeigt, was passiert ist.
4. Führe **HTML-Export öffnen** aus.

Die Schritt-für-Schritt-Fassung ist [Getting started](https://github.com/johannes-kaindl/hypertext-exporter/blob/main/docs/getting-started.md) (englisch).

### Wege in den Export

Die Oberfläche folgt der Sprache von Obsidian, hier stehen die deutschen Namen. Die Bilder und die übrigen Seiten der Doku zeigen die englischen: **Export folder as HTML page…**, **Export current note as HTML page**, **Check HTML export**, **Open HTML export**, **Insert export recipe**.

| Wo | Was es tut |
|---|---|
| Befehl **Ordner als HTML-Seite exportieren…** | Öffnet das Panel auf dem Ordner der aktiven Notiz; **Ordner exportieren** drücken. |
| Befehl **Aktuelle Notiz als HTML-Seite exportieren** | Exportiert ohne Dialog. Eine Notiz mit Block `hypertext:` steht für ihren Ordner, eine ohne wird einzeln exportiert. |
| Dateimenü eines Ordners, **Ordner als HTML-Seite exportieren…** | Öffnet das Panel auf diesem Ordner. |
| Dateimenü einer Notiz, **Notiz als HTML-Seite exportieren** | Wie der Befehl. |
| Befehl **HTML-Export prüfen** | Baut die Seite neu und vergleicht sie mit der am Ziel. |
| Befehl **HTML-Export öffnen** | Öffnet die Seite in der Standard-App (am Handy: das Teilen-Blatt). |
| Befehl **Export-Bauanleitung einfügen** | Schreibt nach deiner Bestätigung eine Start-Bauanleitung ins Frontmatter der aktiven Notiz. Sonst schreibt das Plugin in keine Notiz, außer mit der Kommandozeilen-Aktion `insert-recipe` (siehe [Kommandozeile](#kommandozeile)). |
| `obsidian eval code="await app.plugins.plugins['hypertext-exporter'].api.exportAndWait('<pfad>')"` | Startet einen Export aus einem Skript und liefert die Ergebnisdatei. Siehe [Export from the command line](https://github.com/johannes-kaindl/hypertext-exporter/blob/main/docs/how-to/export-from-the-command-line.md) (englisch). Der Exit-Code ist immer 0; lies `ok` aus der Antwort. |

<a href="https://raw.githubusercontent.com/johannes-kaindl/hypertext-exporter/main/docs/images/findings.png"><img src="https://raw.githubusercontent.com/johannes-kaindl/hypertext-exporter/main/docs/images/thumbs/findings.png" width="380" alt="Der Reiter Befunde (im Bild englisch: Findings) nach einem Export: „0 errors, 3 warnings, 2 notices“ und fünf Einträge, je mit Schwere, Meldung, Code wie field.missing oder link.outside und einem Link zur Notiz"></a><br><sub>Der Reiter Befunde nach einem Export, mit englischer Oberfläche — Klick auf die Vorschau für die volle Größe</sub>

### Die Bauanleitung

Die Bauanleitung ist der Block `hypertext:` im Frontmatter der Einstiegsnotiz. Sie nennt die Gruppen, die Reihenfolge, die Übersichten und was aufklappt. Ohne sie ergibt ein Ordner trotzdem eine gültige Seite: eine Gruppe je Unterordner, ein Block je loser Notiz, alles zu.

```yaml
hypertext:
  version: 1
  title: Trail Notes
  sections:
    - folder: Routes
      overview:
        - status
        - distance_km
        - header: Plan
          template: "{status}, {distance_km} km"
      summary_line:
        - status
    - folder: Gear
  fold:
    headings_from: 2
```

<img src="https://raw.githubusercontent.com/johannes-kaindl/hypertext-exporter/main/docs/images/recipe-in-note.png" width="820" alt="Die Einstiegsnotiz im Quelltext-Modus mit dem Block hypertext oben im Frontmatter, daneben das Panel Export in englischer Oberfläche mit dem Ordner Trail Notes, der Einstiegsnotiz, der Ausgabeform und dem Knopf Export folder (Ordner exportieren)">

Die meisten Schlüssel haben einen deutschen Alias (`sections` heißt auch `bereiche`); die [Recipe reference](https://github.com/johannes-kaindl/hypertext-exporter/blob/main/docs/reference/recipe.md) (englisch) nennt ihn. Ein falsch geschriebener Schlüssel ist eine Warnung, die ihn nennt; ein falscher Wert hält den Lauf an, bevor etwas geschrieben wird.

<a href="https://raw.githubusercontent.com/johannes-kaindl/hypertext-exporter/main/docs/images/page-mobile.png"><img src="https://raw.githubusercontent.com/johannes-kaindl/hypertext-exporter/main/docs/images/thumbs/page-mobile.png" width="380" alt="Dieselbe Seite auf einem handybreiten Bildschirm von 390 Pixeln: Suchzeile, Inhaltslinks und der geöffnete Einstiegsabschnitt passen ohne seitliches Scrollen"></a><br><sub>Die Seite bei 390 Pixel Breite — Klick auf die Vorschau für die volle Größe</sub>

### Bekannte Grenzen

- **Das Teilen-Verzeichnis ist kein Ablageort.** Beim Ziel „Teilen / in anderer App öffnen“ geht die Seite in einen versteckten Ordner im Vault, und der nächste Export löscht dort ältere Dateien gleicher Art ohne Rückfrage.
- **Der Exit-Code der Kommandozeile ist immer 0.** Lies `ok` in der Antwort.
- **Minimiere das Obsidian-Fenster nicht während eines Exports.** Obsidian drosselt ein verdecktes Fenster so stark, dass der Export nicht fertig würde; das Plugin hält dann mit `render.hidden-window` an.
- **Mathe-Schriften machen die Seite größer.** Die MathJax-Schriften, die die Formeln brauchen, stehen in der Seite (bis etwa 400 kB). Eine Schrift, die sich nicht aus der App laden lässt, bleibt draußen, und Formeln zeigen eine Ersatzschrift (`math.font-url`).
- **Ein roher Rahmen in einer Notiz wird durch Text ersetzt.** Ein `<iframe>`, `<object>`, `<embed>` oder `<webview>` im Notiztext wird vor dem Zeichnen zu `[iframe]` und so weiter (`prepare.frame-replaced`).
- **PDF und andere Anhänge stecken nicht in der Seite.** In der Paket-Form (`output: package`, oder `auto` über der Grenze) wird eine PDF nach `media/` geschrieben und verlinkt; sonst zeigt die Seite den Dateinamen (`media.later`). Bilder (auch SVG), Ton und Film stecken in der Seite. Mit `output: file` bleibt ein einzelnes Medium über `output_limit_mb` (20 MB) mit Name und Größe draußen (`media.not-embedded`); die Paket-Form schreibt es als Datei.
- **Ein Mermaid-Diagramm mit einem Backslash bleibt Code**, etwa mit einer Formel wie `$$\frac{a}{b}$$`. Formeln ohne Befehl wie `$$x^2$$` und Umbrüche als `\n` stören nicht.
- **Die Suche hebt höchstens 5000 Treffer hervor.** Ein Wort über zwei Textknoten wird gefunden, aber nicht hervorgehoben.
- **Ein Thema liefert Farben, Schriften und Maße, nicht sein Stilblatt.** Die Seite behält ihren Aufbau; Regeln, `@font-face` und Bilder eines Themes wandern nicht hinein, und Schriften werden nicht eingebettet. Wer die Schrift eines Themes nicht hat, sieht eine Ersatzschrift.
- **Ein nicht aktives Obsidian-Theme liefert nur, was es wörtlich festlegt.** Viele legen so wenig fest: Fehlt einer Seite (hell oder dunkel) die Farbe für Grund oder Text, bleiben dort die Standardfarben, und die Befunde sagen es (`theme.problem`). Das aktive Theme wird gelesen, wie Obsidian es zeigt, aber nur in dem Modus (hell oder dunkel), in dem Obsidian gerade läuft; auch die jeweils andere Fassung der Seite bekommt nur, was das Theme wörtlich festlegt. Viele Themes, das Standard-Theme eingeschlossen, legen dort nichts Verwendbares fest.
- **Noch nicht gebaut und nicht zugesagt:** Bilder aus dem Netz. Ihr Schlüssel wird gelesen und mit einer Warnung beantwortet (`recipe.not-yet`).
- **Ein Paket braucht einen freien Platz.** `output: package` (und `auto` über der Grenze) schreibt einen Ordner `<Name>-package/` mit `index.html`, `media/` und `hypertext-package.json`, der Liste der Dateien, die das Plugin dort geschrieben hat. Der nächste Export erkennt an dieser Liste seinen eigenen Ordner; wer die Seite liest, braucht sie nicht. Das Plugin schreibt in einen leeren oder selbst angelegten Ordner, nie über Dateien, die es nicht kennt, und löscht nichts: Medien eines früheren Exports bleiben liegen. Beim Ziel „Teilen / in anderer App öffnen“ geht das Paket als ZIP-Datei ohne diese Liste an das Teilen-Blatt.
- **`<style>` in Inline-Code kann die Beispiele darunter stören.** Wo eine Notiz `<style>` (oder `<pre>`, `<script>`, `<textarea>`) in Inline-Code nennt und kein schließendes Tag folgt, können Inline-Code und eingerückter Code in den Absätzen darunter auf der Seite falsch aussehen: `&lt;style>` statt `<style>`, und eine lange Zeichenkette statt der Adresse in einem Beispiel wie `<img src="https://…">`. Codeblöcke zwischen Backticks sind nur mit `blocks: all` betroffen.
- **Am iPhone und iPad geht die Seite als Vorschau ohne ihr Skript auf.** Der Export selbst läuft dort (gemessen an einem iPhone mit iOS 26: unter zehn Sekunden, zweimal dieselben Bytes, dieselben Befunde wie am Mac). Die App Dateien zeigt die fertige Seite in einer Vorschau, die kein Skript ausführt: Der Text steht da und eingeklappte Bereiche klappen auf und zu, die Suchzeile und die Knöpfe *Alles aufklappen* und *Alles zuklappen* fehlen. Ihr Teilen-Blatt bietet keinen Browser an, in dem sich die Datei öffnen ließe. Mit Suche läuft die Seite nur, wenn sie von einer Webadresse kommt (eigene Website oder ein Webserver): Gemessen an einem iPhone durchsucht Safari eine kleine Seite. Eine große Seite (gemessen mit 10 MB) lädt Safari am iPhone nicht vollständig, ihr Suchfeld lässt sich nicht antippen. Am Computer öffnet jeder Browser die Datei direkt.
- **Wogegen die Seite nicht schützt:** Inhalt, der täuscht, ein Plugin, das beim Zeichnen einer Notiz etwas tut, und jemand, der die fertige Datei ändert. Siehe [Security and determinism](https://github.com/johannes-kaindl/hypertext-exporter/blob/main/docs/explanation/security-and-determinism.md) (englisch).

## Kommandozeile

Das Plugin meldet Befehle am Kommandozeilen-Interface von Obsidian an. Sie brauchen Obsidian ab 1.12.2 (dieses Plugin ohnehin ab 1.16.2) und das eingeschaltete Interface in den allgemeinen Einstellungen. Sie laufen als `obsidian <befehl>` gegen die laufende Desktop-App und antworten englisch. In einem Vault, der nicht der Standard-Vault ist, erreicht sie nur `vault=<name>` **an erster Stelle**; ohne das antwortet das Interface `Error: Command … not found`. Der Exit-Code des Interfaces ist auch bei Fehlern 0 und stderr leer; `obsidian-shell run` macht daraus Exit 20. Für Skripte `format=json` anhängen und `ok` lesen.

| Befehl | Parameter | Was er tut |
|---|---|---|
| `hypertext-exporter:status` | | Nennt die Befehle, das Ziel aus den Einstellungen und ob das Fenster sichtbar ist |
| `hypertext-exporter:export` | genau eines von `path=`, `file=`, `folder=`; bei `folder=` wahlweise `entry=`; `dry-run`, `limit=` (Befunde, Standard 20) | Schreibt `<name>.html` (als Paket den Ordner `<name>-package/`) und die Ergebnisdatei `<name>.export.json` an das Ziel der Einstellungen; gleichnamige Dateien werden wie in der App ohne Rückfrage ersetzt |
| `hypertext-exporter:check-export` | `path=` oder `file=` (die Einstiegsnotiz); `limit=` | Zeichnet die Seite neu und vergleicht sie Byte für Byte mit der am Ziel; schreibt nichts |
| `hypertext-exporter:insert-recipe` | `path=` oder `file=`; `dry-run`, `overwrite`, `limit=` (Zeilen des Blocks, Standard 40) | Setzt den Start-Block `hypertext:` in eine Notiz; ein echter Lauf braucht `overwrite`, weil die App vorher fragt |

`path=` und `file=` nennen eine Notiz: Mit einem Block `hypertext:` steht sie für ihren Ordner, ohne ihn wird sie einzeln exportiert. `folder=` nennt einen Ordner unterhalb der Wurzel, `entry=` den genauen Pfad seiner Einstiegsnotiz. `check-export` zeichnet die Menge des letzten Exports neu: bei einer Notiz mit Block `hypertext:` ihren Ordner; bei einer Notiz ohne diesen Block den Ordner, den ihre Ergebnisdatei nach einem Ordner-Export nennt (aus der App oder mit `folder=`), sonst die Notiz allein. Der Befehl **HTML-Export prüfen** tut dasselbe.

```text
$ obsidian vault=<vault> hypertext-exporter:export folder=trail dry-run format=json
{"ok":true,"effect":"none","dry_run":true,"planned":{"effect":"created","paths":["trail/trail.html","trail/trail.export.json"]},"data":{"set":"folder","notes":2,"errors":0,"warnings":1, …}, …}

$ obsidian vault=<vault> hypertext-exporter:export folder=trail format=json
{"ok":true,"effect":"created","paths":["trail/trail.html","trail/trail.export.json"], …}

$ obsidian vault=<vault> hypertext-exporter:check-export path=Loose.md
Loose.html is the same as a fresh export of Loose.md.
info output.size: Size of the page: 23911 bytes (23.9 KB)

$ obsidian vault=<vault> hypertext-exporter:insert-recipe path=trail/trail.md format=json
{"ok":false,"error":{"code":"refused", …},"data":{"planned":{"effect":"changed","paths":["trail/trail.md"]}, …}, …}

$ obsidian vault=<vault> hypertext-exporter:insert-recipe path=trail/trail.md overwrite format=json
{"ok":true,"effect":"changed","paths":["trail/trail.md"], …}
```

- **Dauer.** `export` und `check-export` antworten, wenn die Notizen gezeichnet sind. In einem gemessenen Lauf mit 60 erfundenen Notizen (Tabellen, Callouts, Bilder, Mathe, Mermaid) dauerte ein Aufruf etwa 18 Sekunden; 200 solche Notizen brauchten länger als 30 Sekunden. Beide Befehle warten höchstens 240 Sekunden und enden dann mit einem Fehler; ein Export, der diese Grenze erreicht, schreibt nichts.
- **Wer früher aufgibt, hält den Export nicht an.** `obsidian-shell run` beendet einen Aufruf ohne `--timeout` nach 30 Sekunden; der Export läuft in Obsidian weiter und schreibt seine Dateien. Für größere Mengen: `obsidian-shell run --timeout 300 -- vault=<vault> hypertext-exporter:export …`.
- **Fehler in einem Lauf.** Ein Lauf, der mit Fehlern anhält, antwortet `failed` und schreibt wie der Befehl nur die Ergebnisdatei mit `ok:false`; der Probelauf mit `dry-run` schreibt nichts.
- **Abgelehnt, nichts geschrieben:** beim Ziel **Teilen / in anderer App öffnen** (es öffnet einen Dialog des Systems) und bei einem verdeckten oder minimierten Obsidian-Fenster.
- `paths` nennt die Seite und die Ergebnisdatei. Ein Export legt außerdem einen fehlenden Export-Ordner an und als Paket die Dateien in `media/` und `hypertext-package.json`.

## Konfiguration

*Einstellungen* → *Community-Plugins* → **Hypertext Exporter**. Die Bauanleitung in der Einstiegsnotiz beschreibt den Inhalt der Seite. Theme und eigenes CSS lassen sich auch hier setzen; der Stempel der Seite nennt das Thema.

| Einstellung | Standard | Bedeutung |
|---|---|---|
| Ausgabeziel | Neben der Notiz | Oder: **Anhang-Ordner**, **Eigener Ordner** oder **Teilen / in anderer App öffnen** (ein versteckter Ordner, dann das Teilen-Blatt oder die Standard-App). Der Ort ändert die Seite nicht. |
| Eigener Ordner | `exports` | Ordner im Vault. Gilt nur mit dem Ausgabeziel **Eigener Ordner**. |
| Theme | Standard | Aussehen der Seite: Standard, das aktive Obsidian-Theme, ein installiertes oder eine `.css`-Datei aus dem Themen-Ordner. Bauanleitung und Notiz gehen vor. |
| Themen-Ordner | `hypertext-themes` | Ordner im Vault mit eigenen Themes (`.css`). Ein gemeinsamer Wert des Settings Assistant geht vor. Soll ein Theme nicht nach außen gehen, schreib den Kommentar `/* ht-sharing: internal */` in seine Datei: Dann sagen es die Befunde und der Stempel der Seite. Jede `ht-`-Angabe braucht einen eigenen Kommentar. Verweist eine Theme-Datei nach außen (`@import`, ein `url()` auf einen anderen Ort), fehlt dieser Teil auf der Seite, und die Befunde nennen die Zeile. |
| Eigenes CSS | leer | CSS hinter dem Theme. Würde es etwas von außen laden, lässt der Export es weg und sagt es. |

Die Seite heißt `<Notizname>.html`, ein Paket ist der Ordner `<Notizname>-package/`; daneben liegt `<Notizname>.export.json`, die Ergebnisdatei (nicht beim Teilen-Blatt).

Die Bauanleitung (`hypertext:` in der Einstiegsnotiz). Alle Schlüssel, Aliase und Wertregeln stehen in der [Recipe reference](https://github.com/johannes-kaindl/hypertext-exporter/blob/main/docs/reference/recipe.md) (englisch).

| Schlüssel | Werte | Standard | Bedeutung |
|---|---|---|---|
| `version` | `1` | `1` | Fassung des Formats der Bauanleitung. |
| `title` | Text | Titel der Einstiegsnotiz | Titel der Seite. |
| `lang` | `en`, `de` | `en` | Sprache der Texte, die die Seite selbst setzt (Suche, Sprunglink). |
| `sections` | Liste | eine Gruppe je Unterordner | Gruppen und lose Notizen: `folder`, `note`, `source` oder `sources` (eine Gruppe über mehrere Quellen), dazu `title`, `order`, `group_by`, `title_from`, `overview`, `summary_line` (Spalten mit `label`), `open`. |
| `sources` | Liste von Ordnern | keine | Ordner außerhalb des exportierten, die dazugehören, mit `key` und `title`. |
| `fields` | `title`, `order`, `exclude` | die festen Namen | Welches Feld deiner Notizen Titel, Reihenfolge und Ausschluss trägt. |
| `fold` | `headings_from`, `linked_summary` | keine Faltung | Ab welcher Überschriftsebene die Einstiegsnotiz faltet; ob ein Block die Zusatzzeile der Notiz zeigt, auf die er verlinkt. |
| `blocks` | `none`, `core`, `all` | `core` | Welche Codeblöcke gezeichnet werden dürfen: keine (Mermaid bleibt Quelltext), Mermaid und Mathe, oder die jedes Plugins. |
| `remote_images` | `skip` | `skip` | Bilder, Ton und Film mit Adresse im Netz werden nicht eingebettet und zu einem Hinweis mit Link; am Rechner lädt der Export sie nicht. Ein Mermaid-Diagramm, das etwas laden könnte, bleibt als Code stehen; eine Adresse, die ein Diagramm nur zeigt oder verlinkt, stört nicht. Am iPhone ruft Obsidian ein Bild der Form `![](https://…)` noch ab, während es die Notiz für den Export zeichnet; in der Seite steht nur der Hinweis mit Link. Das iPad ist nicht gemessen. Ausnahme überall: was in einer eingebetteten Notiz schon beim Erzeugen lädt (rohes HTML wie `poster` oder `url(...)` in einem `style`, eine YouTube- oder Tweet-Einbettung, eine ladende Formel), wird weiterhin abgerufen. (`embed` ist noch nicht gebaut.) |
| `stamp` | `minimal`, `full` | `minimal` | `full` listet im Kopf der Seite auch die aktiven Community-Plugins. |
| `output` / `output_limit_mb` | `auto`, `file`, `package` / Zahl | `auto` / `20` | `file` ist eine HTML-Datei, `package` ein Ordner mit `index.html`, `media/` und der Liste `hypertext-package.json`. `auto` nimmt bis zur Grenze die Datei, darüber das Paket; über 256 MB nimmt es immer das Paket, auch bei höherer Grenze. |
| `grids` | `states`, `group_columns`, `row_note` | keine | Tabellen, deren Zellen alle Zustandswörter sind, werden zusätzlich als Raster gezeichnet, siehe [Referenz der Bauanleitung](https://github.com/johannes-kaindl/hypertext-exporter/blob/main/docs/reference/recipe.md). |
| `embeds` | `static` | `static` | Nichts aus dem Netz wird eingebettet. |
| `theme` | `default`, `obsidian`, `obsidian:<Name>`, Name einer Datei im Themen-Ordner | die Einstellung | Aussehen der Seite. Ohne ihn gelten die Eigenschaft `webpage-theme` oder `theme` der Notiz, dann die Einstellung. |

## Funktionsweise

Der Export ist eine feste Folge von Schritten. Die Notizen der Menge werden gesammelt und geordnet, die Bauanleitung wird gelesen und geprüft, und jede Notiz zeichnet Obsidians eigener Renderer in einem verborgenen Host in deinem Fenster, damit Callouts, Tabellen, Fußnoten, Mermaid und Mathe aussehen wie in Obsidian. Danach entfernt ein Schutzdurchgang aktive Inhalte, Marken und Links werden umgeschrieben (ein Link auf eine Notiz der Menge wird ein Sprung, ein Link ins Netz oder auf eine Mailadresse bleibt ein Link, jeder andere wird Text), Blöcke falten, Übersichten entstehen aus dem Frontmatter, Bilder werden als `data:`-Adressen eingebettet (in der Paket-Form werden sie Dateien in `media/`), und die Seite entsteht mit einem Stilblock, einem Skript und einer Content-Security-Policy, die deren Prüfsummen trägt. Zuletzt wird der fertige Text zurückgelesen und noch einmal geprüft.

Die Seite ist in drei Schichten geschützt: Obsidians Renderer lässt Skripte weg, das Plugin entfernt sie noch einmal (und Rahmen, Formulare und `<base>`) und prüft dann die fertige Seite ein zweites Mal, und die Policy `default-src 'none'` hindert alles, was durchgerutscht wäre, am Laden und Laufen. Ein Stempel im Kopf der Seite nennt Plugin-Version, Obsidian-Version und -Sprache, Thema und Schalter, ohne Datum, damit eine geänderte Umgebung als geänderte Datei sichtbar wird.

Die reinen Teile (Menge, Bauanleitung, Struktur, Seite, Prüfungen) kennen Obsidian nicht und sind ohne es getestet; nur Zeichnen und Schreiben sprechen mit Obsidian. Die lange Fassung ist [Security and determinism](https://github.com/johannes-kaindl/hypertext-exporter/blob/main/docs/explanation/security-and-determinism.md) (englisch).

## Dokumentation

- [Dokumentations-Index](https://github.com/johannes-kaindl/hypertext-exporter/blob/main/docs/README.md) (englisch)
- [Getting started](https://github.com/johannes-kaindl/hypertext-exporter/blob/main/docs/getting-started.md) — von der Installation zur ersten Seite
- [Troubleshooting](https://github.com/johannes-kaindl/hypertext-exporter/blob/main/docs/troubleshooting.md) — die Meldungen, die du sehen kannst, was sie bedeuten und was zu tun ist

## Lizenz

AGPL-3.0-or-later — siehe [LICENSE](https://github.com/johannes-kaindl/hypertext-exporter/blob/main/LICENSE). Die Dokumentation steht unter CC BY-SA 4.0, siehe [LICENSE-DOCS](https://github.com/johannes-kaindl/hypertext-exporter/blob/main/LICENSE-DOCS).
