# AGENTS.md

Orientierung für KI-Agenten (Claude Code, Codex, …) und Mitwirkende an diesem Repository. Workspace-weite Standards (comply-or-explain): siehe [`../../../workspace/_docs/CONVENTIONS.md`](../../../workspace/_docs/CONVENTIONS.md) (maintainer-lokal, nicht Teil dieses Repos — ignorieren, falls im Klon nicht vorhanden).

**Stand 2026-12-05 (Welle 42):** Der Code ist ins Kit gezogen: `obsidian-kit/src/apps/hypertext-exporter/` (Tests `tests/apps/hypertext-exporter/`); hier bleiben `src/main.ts`, Manifest, `styles.css` (erzeugt mit `npm run styles`: Stil der App plus `SETTING_BODY_HOST_CSS`; nach jedem Neu-Vendoring), Doku, Build, Release, GUI-Smoke samt Fixtures und der Verdrahtungstest. Jede Fachänderung geht über einen Kit-Branch und neues Vendoring. Veröffentlicht ist 0.5.0 (2026-12-09, Theme-Quelle; obsidian-kit 0.138.0, code-kit 0.115.0). Spec und Bauplan liegen im Coding-Cockpit; ältere Stände stehen in `git log` und im Cockpit-Log.

## Project character

**Projekt:** `hypertext-exporter` — Obsidian-Plugin: erzeugt aus einem Ordner (oder einer Notiz) Markdown-Notizen mit Frontmatter deterministisch eine eigenständige, aufklappbare HTML-Seite zum Weitergeben. Die Notizen bleiben die Quelle, die Seite ist ein Erzeugnis, nie von einem Modell geschrieben; sie lädt nichts nach. Steht in der Reihe von epub-exporter, paperize, letterhead und slide-deck. Autor: Johannes Kaindl.

- **Plugin-ID:** `hypertext-exporter`, `isDesktopOnly: false`, `minAppVersion` 1.15.1, Lizenz AGPL-3.0-or-later (Doku CC BY-SA 4.0).
- **TS + esbuild:** `main.js` ist ein Build-Artefakt (`.gitignore`), nicht committet.
- **Stand und Plan:** Spec `$CODING_COCKPIT_VAULT/25_Coding/obsidian-plugins/hypertext-exporter/_SDD/2026-11-18-hypertext-exporter-design.md`, Bauplan `$CODING_COCKPIT_VAULT/25_Coding/obsidian-plugins/hypertext-exporter/_SDD/2026-11-19-hypertext-exporter-bauplan.md` (Cockpit, nicht im Repo).

## Architecture principles

- **Der Code liegt im Kit:** `obsidian-kit/src/apps/hypertext-exporter/` mit `core/` (rein, kein `obsidian`-Import; dort auch der Seitenstil `base-css`, `default-theme`) und `obsidian/`. Hier nur `src/main.ts` (ruft `mountHypertextExporter`); `src/vendor/kit-app/hypertext-exporter/`, `src/vendor/kit/` und `src/vendor/kit-obsidian/` sind vendort (nie von Hand ändern). `check:pure` prüft `src/vendor/kit` und das `core/` der App.
- **Kit-first (Dach-AGENTS.md):** Änderungen am Verhalten entstehen in obsidian-kit (App oder regulärer Baustein) und kommen per kit-sync. Neuer Code im Plugin trägt die Beweislast. Vor dem Bauen: `python3 ../../tools/funktionsinventur/naehte_suche.py <wörter>`; vor dem Commit `python3 ../../tools/bibliothek/gate.py --repo hypertext-exporter --liste`.
- **Feste Folge der Schritte** (Spec 10.2), Marken und Determinismus nach Spec 10.4 und 10.8: keine Uhrzeit, kein Zufallswert, kein Benutzerpfad, keine `app://`-Adresse in der Ausgabe; Reihenfolgen nie mit `localeCompare` und nie nach Dateisystem.
- **Store-Bauart (Spec 8, hält Passed):** (1) `innerHTML` und `outerHTML` nur lesen, nie zuweisen. (2) Kein Node-Modul (`fs`, `path`, `zlib`, `crypto`, `node:*`, `Buffer`), geschrieben wird über die Vault-API; `npm run check:no-node` prüft das für `src/` samt der App, ohne die übrigen vendorten Bausteine. (3) Kein angehängtes `<style>` im Obsidian-Fenster; der Stil der Seite ist eine Zeichenkette in der Ausgabe. (4) `createEl` und `activeDocument` statt `document.createElement` und `document`. (5) Einstellungen über `getSettingDefinitions()`. Keine Laufzeit-Abhängigkeit.

## Commands

```bash
npm run typecheck          # tsc --noEmit
npm test                   # check-no-abs-paths + check-no-nul-bytes + vitest run
npm run check:pure         # kein obsidian-Import in src/vendor/kit und im core/ der App
npm run check:no-node      # kein Node-Modul in src/ und in der App (ohne die vendorten Bausteine)
npm run lint               # check-no-inline-disables + eslint src (eslint-plugin-obsidianmd), 0 Warnungen
npm run build              # esbuild --production → main.js
npm run gate               # typecheck + typecheck:test + typecheck:scripts + test + check:pure + check:no-node + lint + build — vor jedem Commit
npm run shots -- --port <9845>  # README-Bilder (Zweitinstanz + headless Chrome 9844), nur über messlauf.sh, Kopf von scripts/shots.ts; --list zeigt den Vertrag
npm run shots:check        # readme_lint gegen den Bild-Standard
npm run smoke:gui -- --port <9845..9849>   # Treiber gegen eine laufende Zweitinstanz; gestartet wird über messlauf.sh (siehe Gotchas), --list zeigt den Vertrag, --gegenprobe schaltet das Plugin vor P1 ab
sh tools/sync-kit.sh       # Kit vendoren (Pins in tools/kit-sync.json); --check vergleicht nur
```

## Conventions

- Markdown-Dateien: ein Absatz je Zeile (Johannes' Regel seit 2026-09-19). Kein absoluter Benutzerpfad in getrackten `*.md` (Gate `scripts/check-no-abs-paths.mjs`); Vault- und Staging-Orte nur über Variablen (`$CODING_COCKPIT_VAULT`).
- Conventional Commits auf Deutsch, SemVer-Tags ohne `v`, nur berührte Dateien per Pfad stagen. `origin` ist Forgejo; `github` bekommt Branch und Tag nur über `release.mjs`. Kein Release, kein Tag vor der Abnahme.
- **Store-Gate:** kein Inline-`eslint-disable` in `src/` (erzwungen von `scripts/check-no-inline-disables.mjs`); Ausnahmen nur file-scoped in `eslint.overrides.mjs` mit Begründung.
- i18n zweisprachig (EN/DE) in der App (`strings.ts` im Kit) über die Kit-Engine `i18n`. Befunde tragen Code, `variant` und `args` (`Finding`), nie einen Satz; der Satz steht unter `finding.<code>[.<variant>]` in `strings.ts` und entsteht über `findingMessage(f, t)` in der Sprache der Oberfläche (Panel, Ergebnisdatei). Neuer Code oder neue Variante: Eintrag in `finding-codes.ts` (`VARIANTS`) und EN/DE-Text, im Kit `tests/apps/hypertext-exporter/core/finding-text.test.ts` prüft es.
- Release-Tooling liegt zentral unter `../../tools/release/`, nicht im Repo; ein Clone ohne Dach ist nicht release-fähig. Regeln: `../../.claude/rules/release-und-store.md`.
- GUI-Läufe nur in einer Zweitinstanz mit Lock (`../../.claude/rules/obsidian-instanz.md`, `../../.claude/rules/cdp-lock.md`).

## Gotchas

- **GUI-Smoke (eine Befehlszeile, Staging-Vault `hypertext-exporter-smoke`, Port 9845, Ausweichport 9846):** `export REPO=hypertext-exporter VAULT=hypertext-exporter-smoke PORT=9845 SETUP_MIT_PORT=1 && python3 ~/.claude/hooks/obsidian-cdp-lock.py acquire --label hypertext-exporter --intent "GUI-Smoke" --exclusive all --port 9845 --ttl 300 --warten 540 && ../../tools/obsidian-cdp/messlauf.sh` (aus dem Repo, im Hintergrund; Gegenprobe mit `SMOKE_ARGS=--gegenprobe`). Der Vault `hypertext-exporter` gehört der Messung und trägt private Daten, der Smoke fasst ihn nicht an.
- **P9 bis P11 des Smokes starten headless Chrome auf Port 9844** (`--chrome-port`, Standard 9844; Chrome unter `/Applications`, sonst `HT_CHROME`; `pdftotext` im Pfad, sonst `HT_PDFTOTEXT`): dafür vorher `python3 ~/.claude/hooks/obsidian-cdp-lock.py acquire --label hypertext-exporter --intent "headless Chrome" --exclusive all --port 9844 --ttl 600` und danach `release --port 9844`. P9 ist rot, solange die Seite nur den Textinhalt von `style#MJX-CHTML-styles` trägt und nicht die Regeln, die MathJax per `insertRule` nachträgt (Befund 2026-11-24, Task im Coding-Cockpit).
- **focus-crew-Daten kommen in kein Repo und in keinen Commit** (Abnahmefall 1 liegt nur im Cache-Ordner und im Staging-Vault).
- `src/vendor/` gehört kit-sync: `node ../../tools/kit-sync/kit-sync.mjs --check` muss grün sein, Handänderungen fallen dort auf.
- `grep` ist auf diesem Rechner ugrep und respektiert `.gitignore`; Gegenprobe mit einem Begriff, der sicher irgendwo steht.

## Context index

- Recherche zu Kit-Bausteinen und Store-Nachbarn: `$CODING_COCKPIT_VAULT/25_Coding/obsidian-plugins/hypertext-exporter/_SDD/2026-11-18-recherche-kit-bausteine-und-store-nachbarn.md` (Cockpit, nicht im Repo).
- Vor UI-Arbeit: `../../UI-STANDARD.md` und `../../.claude/rules/ui-bausteine.md`; vor einer `styles.css`: `../../.claude/rules/store-css.md`.
- Vor einem GUI-Smoke-Treiber: `../../.claude/rules/gui-smoke-treiber.md`, `../../tools/obsidian-cdp/README.md`.
- Vor einem Release oder Rescan: `../../.claude/rules/release-und-store.md`, Skills `plugin-release-setup` und `store-rescan`.
- Dach-Kontext: `../../AGENTS.md` (Kit-first, Angleichen als Default) und `../../REGISTRY.md` vor dem Lösen eines Problems.

## Memory

Das Coding-Cockpit (`25_Coding/obsidian-plugins/hypertext-exporter/` im Arbeits-Vault) ist die SSOT für Stand, Warum und Entscheidungen. Session-Handoff unter `.remember/` (gitignored).

## Abweichungen von der Leitkonvention

Keine bekannt. Einzige Besonderheit: das zentrale Release-Tooling unter `../../tools/release/` statt eines lokalen `scripts/release.mjs`.
