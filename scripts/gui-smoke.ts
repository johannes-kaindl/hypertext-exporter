/**
 * GUI-Smoke — faehrt die Pruefpunkte gegen ein **laufendes** Obsidian (CORE-TEST-02 b).
 *
 * Bruecke, Vault-Aufbau und Bilanz kommen zentral aus dem Dach (`obsidian-plugins/tools/obsidian-cdp/`);
 * dieser Treiber importiert sie und vendort nichts. Im Repo bleiben nur Pruefpunkte und Fixture.
 *
 * Lauf: `tools/obsidian-cdp/messlauf.sh` (Dach, README § Messlauf in einem Aufruf) startet die Zweitinstanz,
 * baut und raeumt auf; das Rezept steht nur dort. Der Lock steht davor, mit `--exclusive all` (kein Canvas, kein WebGL).
 * Fuer diesen Treiber: `REPO=hypertext-exporter VAULT=hypertext-exporter-smoke SETUP_MIT_PORT=1`.
 *
 * Staging-Vault: `hypertext-exporter-smoke` (nicht `hypertext-exporter`; der gehoert der Messung und traegt private Daten).
 * `--setup` stellt ihn aus `tests/fixtures/` her: `beispiel/` und `ausserhalb/` als Notizen, `obsidian/` als Vault-Konfiguration.
 *
 * Weitere Schalter:
 *   --list         Vertrag anzeigen
 *   --gegenprobe   schaltet das Plugin vor P1 ab; P1 muss dann rot sein (Beleg, dass der Punkt etwas misst)
 *   --chrome-port  Port der headless Chrome-Instanz fuer P9 und P10 (Standard 9844; eigener Lock, nie 9222, nie der Port der Zweitinstanz)
 *
 * `--port` ist Pflicht (auch als `CDP_PORT` lesbar): ohne Angabe bricht der Treiber ab, statt auf die reguläre
 * Instanz (9222) zu greifen. Je Messlauf ein frischer Prozess.
 *
 * Bilanz in vier Zustaenden (`bilanz.ts`): gruen, rot, uebersprungen, nichts gemessen. `PUNKTE` ist der Nenner.
 *
 * Pruefpunkt P18 (Netzbilder): Zaehlserver am Rechner; der Export fragt keine Adresse ab, und eine eingebettete Notiz behaelt ihren Text. P17 ist fuer `ht-sharing` vergeben und noch nicht gebaut.
 * Pruefpunkt P20 (Diagramme): derselbe Zaehlserver; ein Diagramm, das beim Zeichnen etwas laden wuerde, steht als Code auf der Seite, auch bei einem zweiten Export nach der Leseansicht.
 *
 * Pruefpunkt P13 (Theme-Quelle): Datei im Themen-Ordner, aktives und installiertes Obsidian-Theme, je ueber `webpage-theme`; Farben der Seite in Chrome hell und dunkel.
 * Die Probe-Themes legt der Punkt selbst an und entfernt sie.
 *
 * Pruefpunkt P12 (Etappe 7, `gui-smoke-live.ts`): Suchskript der Seite in Chrome (Prüfsumme in der CSP, keine Verletzung, Tippen blendet aus, Escape stellt her).
 *
 * Pruefpunkte P7 bis P10 (Live-Reste der Abnahme Etappe 5, `gui-smoke-live.ts`): rohes iframe (Satz 18), dritter Export nach fremder Mathe,
 * Kaskade der MathJax-Blaetter gegen die Seite in Chrome, rohes details im Druck.
 *
 * Pruefpunkte P2 bis P6 (Task 13): sechs Befehle registriert, Export des Beispielordners ueber den Befehl, zweiter Lauf
 * byte-gleich, Abbruch bei Notiz 3 von 300, `Check HTML export` meldet gleich. Mit `--gegenprobe` laeuft nur P1 (rot erwartet).
 */

import { createHash } from "node:crypto";
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { argv, cwd, env } from "node:process";

import {
  attachTo,
  beimAbbruch,
  bereiteInstanzVor,
  clearNotices,
  clickReal,
  closeExtraLeaves,
  istAbgebrochen,
  ladePluginNeu,
  openNote,
  pollUntil,
  reopenNote,
  requireVisible,
  type Cdp,
} from "../../../tools/obsidian-cdp/cdp.js";
import { filterMathCss } from "../src/vendor/kit-app/hypertext-exporter/core/math-css.js";
import { createBilanz, parseArgs, runDriver, Vorbedingung } from "../../../tools/obsidian-cdp/bilanz.js";
import { buildVault, stagingVaultDir } from "../../../tools/obsidian-cdp/vault.js";
import { zaehlserver } from "../../../tools/obsidian-cdp/zaehlserver.js";
import {
  CHROME_PORT_STANDARD,
  DRUCK_MESSUNG,
  gedruckterText,
  oeffneSeiteInChrome,
  setzeMessStil,
  stilMessung,
  vergleicheStile,
  type StilContainer,
} from "./gui-smoke-live.js";

const REPO_NAME = "hypertext-exporter";
const PLUGIN_ID = "hypertext-exporter";
/** Eigener Staging-Vault; der Filter in `attachTo` haengt an diesem Namen. */
const VAULT_NAME = `${REPO_NAME}-smoke`;
/** Pflicht: `--port` oder `CDP_PORT`; gesetzt in `main()`. Kein Default 9222 (reguläre Instanz). */
let PORT = 0;

/** Soll-Liste (Nenner der Bilanz). */
const PUNKTE = ["P1", "P2", "P3", "P4", "P5", "P6", "P7", "P8", "P9", "P10", "P11", "P12", "P13", "P14", "P15", "P16", "P18", "P19", "P20"] as const;
/** Diagramme, die beim Zeichnen etwas laden: Name und Markdown zu einer Adresse. */
const DIAGRAMM_FORMEN: readonly (readonly [string, (adresse: string) => string])[] = [
  ["bild", (adresse) => `\`\`\`mermaid\nflowchart TD\n  A@{ img: "${adresse}", w: 60, h: 60 }\n  A --> B\n\`\`\``],
];

/** Ein Zaun, den Obsidian nicht als Codeblock liest, und Code an ungewoehnlicher Stelle: Name, Notiztext, was im Export stehen muss. */
const ZAUN_FORMEN: readonly (readonly [string, string, readonly string[]])[] = [
  ["formel", "ANFANG\n\n$$\n```\n$$\n\nMITTE\n\n```\n\nENDE\n", ["ANFANG", "MITTE", "ENDE"]],
  ["html-kommentar", "ANFANG\n\n<!--\n\n```\n\n-->\n\nMITTE\n\n```\n\nENDE\n", ["ANFANG", "MITTE", "ENDE"]],
  ["kommentar", "ANFANG\n\n%%\n```\n%%\n\nMITTE\n\n```\n\nENDE\n", ["ANFANG", "MITTE", "ENDE"]],
  ["ganz-im-kommentar", "ANFANG\n\n%%\n```\nverborgen\n```\n%%\n\nMITTE\n\nENDE\n", ["ANFANG", "MITTE", "ENDE"]],
  ["listenpunkt", "* ANFANG\n\n    ```js\n    befehl()\n    ```\n\nENDE\n", ["ANFANG", "befehl()", "ENDE"]],
  ["eingerueckt", "ANFANG\n\n    ```js\n    befehl()\n    ```\n\nENDE\n", ["ANFANG", "befehl()", "ENDE"]],
  ["gewoehnlich", "ANFANG\n\n```js\nbefehl()\n```\n\nENDE\n", ["ANFANG", "befehl()", "ENDE"]],
];

/** Alle Befehle des Plugins (UI-STANDARD §11, Bauplan Task 13 Step 2). */
const BEFEHLE = ["export-folder", "export-current-note", "check-export", "open-export", "insert-recipe", "open-view"] as const;
const EINSTIEG = "beispiel/beispiel.md";
const AUSGABE_HTML = "beispiel/beispiel.html";
const AUSGABE_JSON = "beispiel/beispiel.export.json";
/** Abbruch-Fall: Ordner mit Einstiegsnotiz (Block `hypertext:`) und so vielen Notizen insgesamt. */
const ABBRUCH_ORDNER = "abbruch";
const ABBRUCH_EINSTIEG = `${ABBRUCH_ORDNER}/00 Start.md`;
const ABBRUCH_HTML = `${ABBRUCH_ORDNER}/00 Start.html`;
const ABBRUCH_JSON = `${ABBRUCH_ORDNER}/00 Start.export.json`;
const ABBRUCH_NOTIZEN = 300;
const ABBRUCH_AB = 3;

const REPO_ROOT = cwd();

/** Probe-Themes fuer P13: je Quelle eigene Grundfarben (hell, dunkel), damit eine Verwechslung auffaellt. */
const THEME_PROBEN = [
  { art: "Datei", wahl: "smoke-datei", pfad: "hypertext-themes/smoke-datei.css", hell: ["#fdf6e3", "#1b2a1b"], dunkel: ["#102010", "#e8f5e8"] },
  { art: "aktives Theme", wahl: "obsidian", pfad: ".obsidian/themes/Smoke Aktiv/theme.css", hell: ["#eef2ff", "#111133"], dunkel: ["#0b0b2a", "#eeeeff"] },
  { art: "installiertes Theme", wahl: "obsidian:Smoke Installiert", pfad: ".obsidian/themes/Smoke Installiert/theme.css", hell: ["#fff4e6", "#20140a"], dunkel: ["#201408", "#ffeedd"] },
] as const;

function rgb(hex: string): string {
  return `rgb(${[1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)).join(", ")})`;
}
const FIXTURES_DIR = join(REPO_ROOT, "tests", "fixtures");

/** Port der headless Chrome-Instanz fuer P9 und P10 (eigener Lock; nie 9222 und nie der Port der Zweitinstanz). */
let CHROME_PORT = CHROME_PORT_STANDARD;
/** Fremde Notiz mit Mathe ausserhalb der Menge (P8), im Staging-Vault angelegt. */
const FREMD_NOTIZ = "ausserhalb/mathe-fremd.md";
const FREMD_TEXT = String.raw`# Fremde Mathe

Außerhalb der Menge: $\alpha + \beta \leq \Gamma$ und $\oint_C \hbar \nabla \cdot \vec{F}$.

$$\sum_{k=1}^{n} \frac{\partial \Omega}{\partial \ell_k} \approx \int \Psi$$
`;
/** Notizen mit Formeln im Beispielordner und die Zahl ihrer `mjx-container` im Lesefenster (P9). */
const MATHE_NOTIZEN: readonly (readonly [string, number])[] = [["beispiel/anhang/blöcke.md", 2], ["beispiel/kapitel/02 Größen und Maße.md", 1]];

/** Version laut `manifest.json` des Repos; P1 vergleicht die geladene Version damit, nicht mit einer zweiten Zahl im Treiber. */
function erwarteteVersion(): string {
  const manifest = JSON.parse(readFileSync(join(REPO_ROOT, "manifest.json"), "utf8")) as { version?: string };
  if (typeof manifest.version !== "string") throw new Error("manifest.json traegt keine Version.");
  return manifest.version;
}

function zeigeVertrag(): void {
  console.log(`Pruefpunkte — ${PUNKTE.length}\n`);
  console.log(`  P15  Zustandsraster (grids): SVG mit Flaechen und Schraffur, Tabelle eingeklappt; dazu fi&#0;le im Code-Block und eine Entity-Probe`);
  console.log(`  P16  output: package: index.html und media/ als file:// in Chrome, zweiter Lauf ok, fremde index.html bleibt`);
  console.log("  P18  Netzbild direkt und in einer eingebetteten Notiz: Hinweis mit Link statt Bild, der Text der eingebetteten Notiz bleibt, der Export fragt nichts ab; Kontrolle: die Leseansicht derselben Notiz fragt beide Adressen ab");
  console.log("  P19  Drei Backticks in Kommentar, Formel, Listenpunkt und eingeruecktem Code (sieben Formen): auf der Seite steht der ganze Text, kein Platzhalterwort");
  console.log("  P20  Ein Diagramm mit einem Netzbild (direkt und in einer eingebetteten Notiz) steht als Code auf der Seite, der Export fragt nichts ab; ein Diagramm mit einer Adresse als Text bleibt gezeichnet; Kontrolle: die Leseansicht derselben Notiz fragt jede Adresse ab");
  console.log(`  P1   Plugin ${PLUGIN_ID} geladen, Version laut manifest.json (heute ${erwarteteVersion()})`);
  console.log(`  P2   alle sechs Befehle registriert (${BEFEHLE.join(", ")})`);
  console.log(`  P3   Befehl export-current-note auf ${EINSTIEG}: ${AUSGABE_HTML} und ${AUSGABE_JSON} da, Ergebnisdatei ok:true, jedes href="#…" der Seite hat ein Ziel`);
  console.log("  P4   zweiter Lauf: Seite und Ergebnisdatei SHA-256-gleich zum ersten");
  console.log(`  P5   Abbruch bei Notiz >= 3 von ${ABBRUCH_NOTIZEN}: Knopf der Fortschrittsanzeige, danach keine neue HTML-Datei, vorhandene SHA-256-gleich, Ergebnisdatei ok:false`);
  console.log("  P6   Befehl check-export auf dem Beispiel meldet \"gleich\"");
  console.log("  P7   Satz 18: Obsidians Lesefenster zeichnet das rohe iframe src=app://x (Kontrolle: Notizende gezeichnet); die exportierte Seite traegt kein iframe, der Ersatz erscheint genau einmal als Befund prepare.frame-replaced (info) in der Ergebnisdatei");
  console.log("  P8   dritter Export nach dem Zeichnen einer fremden Mathe-Notiz (MathJax-Stile wachsen): Seite und Ergebnisdatei SHA-256-gleich zu den ersten beiden");
  console.log(`  P9   Formelstile vollstaendig: berechnete Stile der MathJax-Elemente in Obsidian gegen die Seite als file:// in headless Chrome (Port ${CHROME_PORT}), Gegenprobe mit eingeschleuster Regel`);
  console.log("  P10  Kaskade: dieselben Regeln aus dem Stylesheet von Obsidian, durch filterMathCss geordnet (ein Blatt, zwei Blaetter vertauscht), in die Seite gelegt: berechnete Stile gleich");
  console.log("  P11  Druck: rohes details der Seite unter print: ::details-content sichtbar, Text im PDF (printToPDF, pdftotext), Gegenprobe mit versteckender Regel; Range.getBoundingClientRect nur mitgeschrieben");
  console.log(`  P13  Theme: je ein Export mit webpage-theme ${THEME_PROBEN.map((p) => `${p.wahl} (${p.art})`).join(", ")}: Grund und Text der Seite in headless Chrome hell und dunkel gleich den Farben der Probe; Gegenprobe: ohne webpage-theme keine der Farben`);
  console.log("  P14  Mermaid: Kanten und Pfeilspitzen des Flussdiagramms der Seite haben in headless Chrome hell und dunkel einen sichtbaren Strich (berechnete Farbe weicht vom Grund ab, Breite > 0); die Meldung nennt je Modus Zahl der Kanten, Strichfarbe, Breite und Pfeilspitzen");
  console.log("  P12  Suche: die Seite traegt genau ein <script>, dessen SHA-256 in der CSP steht; als file:// in headless Chrome ohne CSP-Verletzung, der Werkzeug-Block erscheint; ein Wort aus dem Beispiel (Eingabe per Protokoll) blendet Bereiche ohne Treffer aus, hebt hervor und zaehlt, Escape stellt den Stand davor her; Gegenprobe: ein Byte im Skript geaendert, dann bleibt der Block verborgen und die CSP meldet eine Verletzung");
}

/** Staging-Vault aus `tests/fixtures/` herstellen. `buildVault` erwartet `notes/` und `obsidian/`; die Notizen
 *  liegen hier als `beispiel/` und `ausserhalb/` nebeneinander, deshalb wird der Fixture-Ort kurz zusammengesetzt. */
function setup(): void {
  const vaultDir = stagingVaultDir(VAULT_NAME);
  const arbeit = mkdtempSync(join(tmpdir(), "ht-smoke-fixture-"));
  try {
    mkdirSync(join(arbeit, "notes"));
    cpSync(join(FIXTURES_DIR, "beispiel"), join(arbeit, "notes", "beispiel"), { recursive: true });
    cpSync(join(FIXTURES_DIR, "ausserhalb"), join(arbeit, "notes", "ausserhalb"), { recursive: true });
    cpSync(join(FIXTURES_DIR, "obsidian"), join(arbeit, "obsidian"), { recursive: true });
    const log = buildVault({
      repoRoot: REPO_ROOT,
      vaultDir,
      fixtureDir: arbeit,
      pluginId: PLUGIN_ID,
      pluginFiles: ["main.js", "manifest.json", "styles.css"],
    });
    console.log(`Staging-Vault: ${vaultDir}`);
    for (const zeile of log) console.log(`  ${zeile}`);
  } finally {
    rmSync(arbeit, { recursive: true, force: true });
  }
  console.log(
    "\nNaechster Schritt: Zweitinstanz mit eigenem Profil und Port auf diesen Vault starten (`messlauf.sh`, Dateikopf).\n" +
    `Danach: npm run smoke:gui -- --port ${PORT}`,
  );
}

interface PluginStand {
  da: boolean;
  aktiv: boolean;
  manifestVersion: string | null;
  instanzVersion: string | null;
}


interface ErgebnisBefund { severity: string; code: string; message: string; notePath?: string }
interface ErgebnisDatei { ok: boolean; path: string | null; errors: number; warnings: number; infos: number; findings?: ErgebnisBefund[] }

function befehl(id: string): string {
  return `${PLUGIN_ID}:${id}`;
}

/** Eine vorhandene Notiz im Hauptbereich oeffnen und aktiv machen (die Befehle arbeiten auf der aktiven Notiz). */
async function oeffne(cdp: Cdp, pfad: string): Promise<void> {
  const ok = await cdp.evaluate<boolean>(`
    const file = app.vault.getAbstractFileByPath(${JSON.stringify(pfad)});
    if (!file) return false;
    const leaf = app.workspace.getMostRecentLeaf(app.workspace.rootSplit) ?? app.workspace.getLeaf(true);
    await leaf.openFile(file);
    app.workspace.setActiveLeaf(leaf, { focus: true });
    await new Promise((r) => setTimeout(r, 200));
    return app.workspace.getActiveFile()?.path === ${JSON.stringify(pfad)};
  `);
  if (!ok) throw new Vorbedingung(`Notiz ${pfad} liess sich nicht oeffnen`);
}

/** Befehl ueber die Befehlspalette-Schnittstelle ausfuehren; `false`, wenn er nicht verfuegbar ist (checkCallback). */
function fuehreAus(cdp: Cdp, id: string): Promise<boolean> {
  return cdp.evaluate<boolean>(`return app.commands.executeCommandById(${JSON.stringify(befehl(id))}) === true;`);
}

/** SHA-256 einer Vault-Datei (hex) oder `null`, wenn sie fehlt. */
function sha(cdp: Cdp, pfad: string): Promise<string | null> {
  return cdp.evaluate<string | null>(`
    const a = app.vault.adapter;
    if (!(await a.exists(${JSON.stringify(pfad)}))) return null;
    const d = await crypto.subtle.digest("SHA-256", await a.readBinary(${JSON.stringify(pfad)}));
    return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, "0")).join("");
  `);
}

function mtime(cdp: Cdp, pfad: string): Promise<number | null> {
  return cdp.evaluate<number | null>(`
    const st = await app.vault.adapter.stat(${JSON.stringify(pfad)});
    return st ? st.mtime : null;
  `);
}

function liesJson(cdp: Cdp, pfad: string): Promise<ErgebnisDatei | null> {
  return cdp.evaluate<ErgebnisDatei | null>(`
    const a = app.vault.adapter;
    if (!(await a.exists(${JSON.stringify(pfad)}))) return null;
    try { return JSON.parse(await a.read(${JSON.stringify(pfad)})); } catch { return null; }
  `);
}

/** Wartet, bis `pfad` neuer ist als `seit` (mtime); die Ergebnisdatei wird nach der Seite geschrieben und zeigt das Ende eines Laufs an. */
async function warteAufNeuere(cdp: Cdp, pfad: string, seit: number | null, was: string): Promise<void> {
  const da = await pollUntil<boolean>(cdp, `
    const st = await app.vault.adapter.stat(${JSON.stringify(pfad)});
    return Boolean(st) && st.mtime > ${seit ?? 0};
  `, 60_000, 200);
  if (!da) throw new Vorbedingung(`${was}: ${pfad} wurde nicht neu geschrieben (60 s)`);
}

async function schreibeNotiz(cdp: Cdp, pfad: string, text: string): Promise<void> {
  await cdp.evaluate(`
    const a = app.vault.adapter;
    const ordner = ${JSON.stringify(pfad)}.split("/").slice(0, -1).join("/");
    if (!(await a.exists(ordner))) await app.vault.createFolder(ordner);
    const alt = app.vault.getAbstractFileByPath(${JSON.stringify(pfad)});
    if (alt) await app.vault.modify(alt, ${JSON.stringify(text)}); else await app.vault.create(${JSON.stringify(pfad)}, ${JSON.stringify(text)});
    await new Promise((r) => setTimeout(r, 1200));
    return true;
  `);
}

/** Notiz oeffnen, Befehl export-current-note, auf die neue Ergebnisdatei warten und sie lesen. */
async function exportiere(cdp: Cdp, notiz: string, json: string): Promise<ErgebnisDatei> {
  const vorher = await mtime(cdp, json);
  await oeffne(cdp, notiz);
  if (!(await fuehreAus(cdp, "export-current-note"))) throw new Vorbedingung("export-current-note war nicht verfuegbar");
  await warteAufNeuere(cdp, json, vorher, `Export ${notiz}`);
  const stand = await liesJson(cdp, json);
  if (stand === null) throw new Vorbedingung(`${json} unlesbar`);
  return stand;
}

interface LinkStand { anker: number; ohneZiel: string[] }

/** Jeder `href="#…"` der Seite braucht ein Element mit dieser `id` (oder einen `a[name]`). */
function pruefeAnker(cdp: Cdp, pfad: string): Promise<LinkStand> {
  return cdp.evaluate<LinkStand>(`
    const html = await app.vault.adapter.read(${JSON.stringify(pfad)});
    const doc = new DOMParser().parseFromString(html, "text/html");
    const ids = new Set([...doc.querySelectorAll("[id]")].map((e) => e.id).concat([...doc.querySelectorAll("a[name]")].map((e) => e.getAttribute("name"))));
    const links = [...doc.querySelectorAll('a[href^="#"]')].map((a) => a.getAttribute("href")).filter((h) => h.length > 1);
    const ziel = (h) => { let x = h.slice(1); try { x = decodeURIComponent(x); } catch {} return x; };
    return { anker: links.length, ohneZiel: [...new Set(links.filter((h) => !ids.has(ziel(h))))] };
  `);
}

/** Der Abbruch-Fall im Staging-Vault: Einstieg mit Block, 299 kurze Notizen, eine HTML-Platzhalterdatei und eine alte Ergebnisdatei `ok:true`. */
async function legeAbbruchFallAn(cdp: Cdp): Promise<void> {
  await cdp.evaluate<boolean>(`
    const a = app.vault.adapter;
    if (!(await a.exists(${JSON.stringify(ABBRUCH_ORDNER)}))) await app.vault.createFolder(${JSON.stringify(ABBRUCH_ORDNER)});
    const schreibe = async (pfad, text) => {
      const f = app.vault.getAbstractFileByPath(pfad);
      if (f) await app.vault.modify(f, text); else await app.vault.create(pfad, text);
    };
    await schreibe(${JSON.stringify(ABBRUCH_EINSTIEG)}, "---\\nhypertext:\\n  version: 1\\n---\\n\\n# Start\\n\\nEinstieg des Abbruch-Falls.\\n");
    for (let i = 1; i < ${ABBRUCH_NOTIZEN}; i++) {
      const nr = String(i).padStart(3, "0");
      await schreibe(${JSON.stringify(ABBRUCH_ORDNER)} + "/n" + nr + ".md", "# Notiz " + nr + "\\n\\nKurzer Text " + nr + ".\\n");
    }
    await a.write(${JSON.stringify(ABBRUCH_HTML)}, "<!-- vorhandene Ausgabe, darf der Abbruch nicht aendern -->\\n");
    await a.write(${JSON.stringify(ABBRUCH_JSON)}, JSON.stringify({ ok: true, path: ${JSON.stringify(ABBRUCH_HTML)}, errors: 0, warnings: 0, infos: 0, findings: [] }) + "\\n");
    return true;
  `);
}

/** Eine vorhandene Notiz im Lesemodus neu oeffnen (Pfade ohne Rücksicht auf die Unicode-Form: `ö` kann als ein oder zwei Zeichen im Dateinamen stehen). */
async function oeffneLesemodus(cdp: Cdp, pfad: string): Promise<void> {
  const ok = await cdp.evaluate<boolean>(`
    const soll = ${JSON.stringify(pfad)}.normalize("NFC");
    const file = app.vault.getFiles().find((f) => f.path.normalize("NFC") === soll);
    if (!file) return false;
    const alt = app.workspace.getMostRecentLeaf(app.workspace.rootSplit);
    if (alt) alt.detach();
    await new Promise((r) => setTimeout(r, 300));
    const leaf = app.workspace.getLeaf(true);
    await leaf.openFile(file, { state: { mode: "preview" } });
    app.workspace.setActiveLeaf(leaf, { focus: true });
    await new Promise((r) => setTimeout(r, 400));
    return true;
  `);
  if (!ok) throw new Vorbedingung(`Notiz ${pfad} nicht gefunden`);
}

/** Zustand von `style#MJX-CHTML-styles`: Regeln im Stylesheet (CSSOM) gegen die Zeichen im Textinhalt des Elements. MathJax haengt neue Regeln per `insertRule` an; der Textinhalt waechst nicht mit. */
interface MathStile { regeln: number; textZeichen: number }
function mathStile(cdp: Cdp): Promise<MathStile> {
  return cdp.evaluate<MathStile>(`
    const el = [...document.querySelectorAll("style#MJX-CHTML-styles")];
    return { regeln: el.reduce((n, e) => n + (e.sheet?.cssRules.length ?? 0), 0), textZeichen: el.reduce((n, e) => n + (e.textContent ?? "").length, 0) };
  `);
}

/** Alle Regeln der MathJax-Stylesheets als Text (CSSOM), in der Reihenfolge des Stylesheets. */
function mathRegeln(cdp: Cdp): Promise<string[]> {
  return cdp.evaluate<string[]>(`return [...document.querySelectorAll("style#MJX-CHTML-styles")].flatMap((e) => [...(e.sheet?.cssRules ?? [])].map((r) => r.cssText));`);
}

/** Was Obsidians Renderer aus dem rohen `<iframe>` der Fixture macht: `anhang/blöcke.md` im Lesefenster, bis ans Ende gerollt (Abschnitte werden erst beim Rollen gezeichnet). */
interface LesefensterBild { iframes: number; iframeHtml: string | null; details: number; ende: boolean }
function zeichneLesefenster(cdp: Cdp): Promise<LesefensterBild> {
  return cdp.evaluate<LesefensterBild>(`
    const v = document.querySelector(".markdown-preview-view");
    let ende = false;
    for (let i = 0; i < 12 && !ende; i++) {
      v.scrollTop = v.scrollHeight;
      await new Promise((r) => setTimeout(r, 400));
      ende = /Rohes Aufklappfeld/.test(v.textContent ?? "");
    }
    const ifr = v.querySelector("iframe");
    return { iframes: v.querySelectorAll("iframe").length, iframeHtml: ifr ? ifr.outerHTML : null, details: v.querySelectorAll("details").length, ende };
  `);
}

const KNOPF_ABBRECHEN = `[...(activeDocument ?? document).querySelectorAll(".notice button")].find((b) => b.textContent.trim() === "Cancel")`;

/** Wartet, bis die Fortschrittsanzeige Notiz `ab` oder mehr meldet („Exporting… 3/300 · …“), und liefert die Zahl. */
async function warteAufNotiz(cdp: Cdp, ab: number): Promise<number | null> {
  return pollUntil<number>(cdp, `
    for (const n of (activeDocument ?? document).querySelectorAll(".notice")) {
      const m = /(\\d+)\\/(\\d+)/.exec(n.textContent ?? "");
      const knopf = [...n.querySelectorAll("button")].find((b) => b.textContent.trim() === "Cancel");
      if (m && knopf && Number(m[2]) >= 100 && Number(m[1]) >= ${ab}) return Number(m[1]);
    }
    return null;
  `, 60_000, 25);
}

async function meldungenMit(cdp: Cdp, muster: string): Promise<string | null> {
  return pollUntil<string>(cdp, `
    for (const n of (activeDocument ?? document).querySelectorAll(".notice")) {
      const text = (n.textContent ?? "").trim();
      if (${muster}.test(text)) return text;
    }
    return null;
  `, 60_000, 200);
}

async function lauf(gegenprobe: boolean): Promise<void> {
  const cdp = await attachTo("workspace", PORT, VAULT_NAME);
  if (!cdp) {
    throw new Error(
      `Kein Obsidian-Fenster fuer Vault "${VAULT_NAME}" auf Port ${PORT}. ` +
      "Laeuft die Zweitinstanz (Profil, Port, Vault in obsidian.json — siehe Dateikopf)?",
    );
  }

  const konsole: string[] = [];
  const bilanz = createBilanz({ punkte: PUNKTE });
  let abgeschaltet = false;

  // Die Gegenprobe schaltet das Plugin ab; der Normalweg (`finally`) und ein Abbruch stellen es mit demselben Schritt wieder her.
  const cleanupState = async (): Promise<void> => {
    if (!abgeschaltet) return;
    await cdp.evaluate(`await app.plugins.enablePlugin(${JSON.stringify(PLUGIN_ID)}); return true;`);
    abgeschaltet = false;
  };
  const zustand = beimAbbruch(cleanupState, "Plugin nach der Gegenprobe wieder einschalten");

  try {
    await cdp.mitschnitt((zeile) => konsole.push(zeile));
    await requireVisible(cdp);
    // Vertrauensdialog, Restricted Mode und Plugin-Ladung erledigt die Bruecke (frisches Profil).
    const instanz = await bereiteInstanzVor(cdp, { pluginIds: [PLUGIN_ID], nurVault: VAULT_NAME, sprache: "en" });
    console.log(`Instanz vorbereitet: ${instanz.hinweis}`);
    await closeExtraLeaves(cdp);

    // Herkunft und Frische des Builds im Vault gegen den Repo-Stand (CORE-TEST-08 a), dann Neuladen.
    const neu = await ladePluginNeu(cdp, PLUGIN_ID, { repoMainJs: join(REPO_ROOT, "main.js") });
    if (!neu.geladen) throw new Error(`Plugin ${PLUGIN_ID} nicht aktiv — ${neu.hinweis}`);
    if (!neu.aktuell) throw new Error(neu.hinweis);
    console.log(`${neu.hinweis}\n`);

    if (gegenprobe) {
      abgeschaltet = true;
      await cdp.evaluate(`await app.plugins.disablePlugin(${JSON.stringify(PLUGIN_ID)}); return true;`);
      console.log("Gegenprobe: Plugin abgeschaltet, P1 muss rot sein.");
    }

    await bilanz.punkt("P1", async () => {
      const erwartet = erwarteteVersion();
      const stand = await cdp.evaluate<PluginStand>(`
        const id = ${JSON.stringify(PLUGIN_ID)};
        const plugin = app.plugins.plugins[id];
        return {
          da: Boolean(plugin),
          aktiv: app.plugins.enabledPlugins.has(id),
          manifestVersion: app.plugins.manifests[id]?.version ?? null,
          instanzVersion: plugin?.manifest?.version ?? null,
        };
      `);
      const text = `Plugin-Objekt ${stand.da ? "da" : "fehlt"}, eingeschaltet ${stand.aktiv}, Version Manifest ${stand.manifestVersion}, Instanz ${stand.instanzVersion}, erwartet ${erwartet}`;
      const ok = stand.da && stand.aktiv && stand.manifestVersion === erwartet && stand.instanzVersion === erwartet;
      bilanz.record("P1", ok, ok ? `Plugin geladen, Version ${erwartet} (${text})` : text);
    });

    if (gegenprobe) {
      for (const p of PUNKTE.slice(1)) bilanz.skipped(p, "Gegenprobe: das Plugin ist abgeschaltet, nur P1 misst");
      return;
    }

    let seiteHash: string | null = null;
    let jsonHash: string | null = null;

    await bilanz.punkt("P2", async () => {
      const fehlen = await cdp.evaluate<string[]>(`
        return ${JSON.stringify(BEFEHLE)}.filter((id) => !app.commands.commands[${JSON.stringify(PLUGIN_ID + ":")} + id]);
      `);
      bilanz.record("P2", fehlen.length === 0, fehlen.length === 0 ? `alle ${BEFEHLE.length} Befehle registriert` : `fehlen: ${fehlen.join(", ")}`);
    });

    await bilanz.punkt("P3", async () => {
      await cdp.evaluate<boolean>(`
        for (const p of [${JSON.stringify(AUSGABE_HTML)}, ${JSON.stringify(AUSGABE_JSON)}]) if (await app.vault.adapter.exists(p)) await app.vault.adapter.remove(p);
        return true;
      `);
      await oeffne(cdp, EINSTIEG);
      await clearNotices(cdp);
      if (!(await fuehreAus(cdp, "export-current-note"))) throw new Vorbedingung("export-current-note war nicht verfuegbar (keine aktive Markdown-Notiz?)");
      const ergebnis = await pollUntil<ErgebnisDatei>(cdp, `
        const a = app.vault.adapter;
        if (!(await a.exists(${JSON.stringify(AUSGABE_JSON)}))) return null;
        try { return JSON.parse(await a.read(${JSON.stringify(AUSGABE_JSON)})); } catch { return null; }
      `, 90_000, 300);
      if (!ergebnis) throw new Vorbedingung(`${AUSGABE_JSON} entstand nicht (90 s)`);
      seiteHash = await sha(cdp, AUSGABE_HTML);
      jsonHash = await sha(cdp, AUSGABE_JSON);
      const anker = seiteHash === null ? null : await pruefeAnker(cdp, AUSGABE_HTML);
      const text =
        `Ergebnisdatei ok:${String(ergebnis.ok)} Fehler ${ergebnis.errors}, Seite ${seiteHash === null ? "fehlt" : "da"}, ` +
        `${anker?.anker ?? 0} Anker, ohne Ziel: ${anker === null || anker.ohneZiel.length === 0 ? "keiner" : anker.ohneZiel.join(" ")}`;
      const ok = ergebnis.ok && seiteHash !== null && jsonHash !== null && anker !== null && anker.anker > 0 && anker.ohneZiel.length === 0;
      bilanz.record("P3", ok, text);
    });

    await bilanz.punkt("P4", async () => {
      if (seiteHash === null || jsonHash === null) throw new Vorbedingung("P3 hat keinen ersten Lauf geliefert");
      const vorher = await mtime(cdp, AUSGABE_JSON);
      await oeffne(cdp, EINSTIEG);
      if (!(await fuehreAus(cdp, "export-current-note"))) throw new Vorbedingung("export-current-note war nicht verfuegbar");
      await warteAufNeuere(cdp, AUSGABE_JSON, vorher, "zweiter Lauf");
      const seite2 = await sha(cdp, AUSGABE_HTML);
      const json2 = await sha(cdp, AUSGABE_JSON);
      bilanz.record("P4", seite2 === seiteHash && json2 === jsonHash, `Seite ${seite2 === seiteHash ? "gleich" : "ABWEICHEND"} (${String(seite2).slice(0, 12)}), Ergebnisdatei ${json2 === jsonHash ? "gleich" : "ABWEICHEND"}`);
    });

    await bilanz.punkt("P5", async () => {
      await legeAbbruchFallAn(cdp);
      const vorher = await sha(cdp, ABBRUCH_HTML);
      await oeffne(cdp, ABBRUCH_EINSTIEG);
      await clearNotices(cdp);
      if (!(await fuehreAus(cdp, "export-current-note"))) throw new Vorbedingung("export-current-note war nicht verfuegbar");
      const bei = await warteAufNotiz(cdp, ABBRUCH_AB);
      if (bei === null) throw new Vorbedingung(`die Fortschrittsanzeige erreichte nie Notiz ${ABBRUCH_AB} (Lauf zu schnell, zu frueh fertig oder keine Anzeige)`);
      if (!(await clickReal(cdp, KNOPF_ABBRECHEN))) throw new Vorbedingung("der Abbrechen-Knopf der Fortschrittsanzeige liess sich nicht klicken");
      // Die alte Ergebnisdatei (ok:true) muss durch ok:false ersetzt werden; das zeigt das Ende des abgebrochenen Laufs.
      const ergebnis = await pollUntil<ErgebnisDatei>(cdp, `
        const a = app.vault.adapter;
        try { const j = JSON.parse(await a.read(${JSON.stringify(ABBRUCH_JSON)})); return j.ok === false ? j : null; } catch { return null; }
      `, 60_000, 200);
      if (!ergebnis) throw new Vorbedingung("nach dem Abbrechen wurde die Ergebnisdatei nicht auf ok:false gesetzt (60 s)");
      const nachher = await sha(cdp, ABBRUCH_HTML);
      const dateien = await cdp.evaluate<string[]>(`return (await app.vault.adapter.list(${JSON.stringify(ABBRUCH_ORDNER)})).files.filter((f) => !f.endsWith(".md"));`);
      const fremd = dateien.filter((f) => f !== ABBRUCH_HTML && f !== ABBRUCH_JSON);
      const ok = vorher !== null && nachher === vorher && fremd.length === 0 && ergebnis.path === null;
      bilanz.record("P5", ok, `abgebrochen bei Notiz ${bei}, vorhandene Seite ${nachher === vorher ? "unveraendert" : "VERAENDERT"}, Ergebnisdatei ok:false path:${String(ergebnis.path)}, weitere Dateien: ${fremd.length === 0 ? "keine" : fremd.join(" ")}`);
    });

    await bilanz.punkt("P6", async () => {
      await oeffne(cdp, EINSTIEG);
      await clearNotices(cdp);
      if (!(await fuehreAus(cdp, "check-export"))) throw new Vorbedingung("check-export war nicht verfuegbar");
      const meldung = await meldungenMit(cdp, "/same as a fresh run|differs from a fresh run|No export yet/");
      if (meldung === null) throw new Vorbedingung("check-export zeigte keine Meldung (60 s)");
      bilanz.record("P6", /same as a fresh run/.test(meldung), meldung);
    });

    const seiteImVault = join(stagingVaultDir(VAULT_NAME), AUSGABE_HTML);

    await bilanz.punkt("P7", async () => {
      const html = await cdp.evaluate<string | null>(`
        const a = app.vault.adapter;
        return (await a.exists(${JSON.stringify(AUSGABE_HTML)})) ? await a.read(${JSON.stringify(AUSGABE_HTML)}) : null;
      `);
      const ergebnis = await liesJson(cdp, AUSGABE_JSON);
      if (html === null || ergebnis === null) throw new Vorbedingung("keine exportierte Seite oder Ergebnisdatei (P3)");
      const befunde = ergebnis.findings ?? [];
      const seiteIframes = (html.match(/<iframe/gi) ?? []).length;
      const platzhalter = (html.match(/\[iframe\]/g) ?? []).length;
      const guard = befunde.filter((b) => b.code === "guard.removed");
      const ersetzt = befunde.filter((b) => b.code === "prepare.frame-replaced");
      // Obsidians Renderer, roh (ohne Vorbehandlung): dieselbe Notiz im Lesefenster; Kontrolle: das letzte Stück der Notiz (rohes details) wurde gezeichnet.
      await oeffneLesemodus(cdp, "beispiel/anhang/blöcke.md");
      const roh = await zeichneLesefenster(cdp);
      if (!roh.ende) throw new Vorbedingung("Kontrolle: das Lesefenster zeichnete das Ende der Notiz nicht (rohes details fehlt)");
      const weg =
        roh.iframes === 0 ? "der Renderer entfernt das iframe schon beim Zeichnen"
        : "der Renderer laesst das iframe stehen, die Vorbehandlung (export-prepare) ersetzt es vor dem Zeichnen";
      const befundWeg = ersetzt.length === 0 ? "KEIN Befund fuer das iframe in der Ergebnisdatei" : `Befund: ${ersetzt.map((b) => `${b.code} (${b.severity}) ${b.message}`).join(" | ")}`;
      const ok = seiteIframes === 0 && ersetzt.length === 1 && ersetzt[0]?.severity === "info";
      bilanz.record("P7", ok,
        `roher Renderer (Lesefenster): ${roh.iframes} iframe${roh.iframeHtml ? ` ${roh.iframeHtml}` : ""} (Kontrolle: Ende der Notiz gezeichnet, details ${roh.details}) -> ${weg}; Seite: ${seiteIframes} iframe, Platzhalter "[iframe]" ${platzhalter}x; ` +
        `guard.removed ${guard.length}x${guard.length ? ` (${guard.map((b) => b.message).join("; ")})` : ""}; ${befundWeg}; Befunde gesamt ${befunde.length}`);
    });

    await bilanz.punkt("P8", async () => {
      if (seiteHash === null || jsonHash === null) throw new Vorbedingung("P3 hat keinen ersten Lauf geliefert");
      const davor = await mathStile(cdp);
      await openNote(cdp, FREMD_NOTIZ, FREMD_TEXT, "preview");
      const gezeichnet = await pollUntil<number>(cdp, `
        const n = document.querySelectorAll(".markdown-preview-view mjx-container").length;
        return n >= 3 ? n : null;
      `, 30_000, 250);
      if (gezeichnet === null) throw new Vorbedingung("die fremde Notiz zeigte keine drei Formeln (30 s)");
      await new Promise((r) => setTimeout(r, 600));
      const danach = await mathStile(cdp);
      if (danach.regeln <= davor.regeln) throw new Vorbedingung(`Kontrolle: die MathJax-Stile wuchsen nicht (${davor.regeln} -> ${danach.regeln} Regeln); der Punkt wuerde nichts messen`);
      const vorher = await mtime(cdp, AUSGABE_JSON);
      await oeffne(cdp, EINSTIEG);
      await clearNotices(cdp);
      if (!(await fuehreAus(cdp, "export-current-note"))) throw new Vorbedingung("export-current-note war nicht verfuegbar");
      await warteAufNeuere(cdp, AUSGABE_JSON, vorher, "dritter Lauf");
      const seite3 = await sha(cdp, AUSGABE_HTML);
      const json3 = await sha(cdp, AUSGABE_JSON);
      const nachStile = await mathStile(cdp);
      bilanz.record("P8", seite3 === seiteHash && json3 === jsonHash,
        `MathJax-Regeln im Stylesheet ${davor.regeln} -> ${danach.regeln} (nach dem Export ${nachStile.regeln}), Textinhalt des Style-Elements ${davor.textZeichen} -> ${danach.textZeichen} Zeichen, ${gezeichnet} Formeln der fremden Notiz; dritter Lauf: Seite ${seite3 === seiteHash ? "gleich" : "ABWEICHEND"} (${String(seite3).slice(0, 12)} gegen ${String(seiteHash).slice(0, 12)}), Ergebnisdatei ${json3 === jsonHash ? "gleich" : "ABWEICHEND"}`);
    });

    /** Berechnete Stile der Formeln in Obsidians Lesefenster (Original-Blaetter); Zeichen der Formeln der Seite und alle Regeln des Stylesheets. */
    const messeInstanz = async (): Promise<{ container: StilContainer[]; regeln: string[] }> => {
      const container: StilContainer[] = [];
      for (const [pfad, erwartet] of MATHE_NOTIZEN) {
        await oeffneLesemodus(cdp, pfad);
        const da = await pollUntil<number>(cdp, `
          const n = document.querySelectorAll(".markdown-preview-view mjx-container").length;
          return n >= ${erwartet} ? n : null;
        `, 30_000, 250);
        if (da === null) throw new Vorbedingung(`${pfad}: weniger als ${erwartet} Formeln im Lesefenster (30 s)`);
        await new Promise((r) => setTimeout(r, 600));
        container.push(...(await cdp.evaluate<StilContainer[]>(stilMessung(".markdown-preview-view mjx-container"))));
      }
      return { container, regeln: await mathRegeln(cdp) };
    };
    const schleuseEin = (chrome: { cdp: Cdp }, css: string): Promise<void> => setzeMessStil(chrome.cdp, css);
    const entferne = (chrome: { cdp: Cdp }): Promise<void> => setzeMessStil(chrome.cdp, "");
    const zeigeAbweichungen = (v: ReturnType<typeof vergleicheStile>): string => {
      const eig = Object.entries(v.nachEigenschaft).map(([n, e]) => `${n} ${e.n}x (${e.beispiele.map((b) => b.slice(0, 90)).join("; ")})`).join(" | ");
      return `Container Obsidian ${v.containerA}, Seite ${v.containerB}, gepaart ${v.gepaart} (nur Obsidian ${v.nurA}, nur Seite ${v.nurB}); ${v.elemente} Elemente, ${v.werte} Werte, ${v.abweichungen} Abweichungen${eig ? `: ${eig}` : ""}; Breiten (Schrift und Umgebung, nicht gewertet) ${v.schriftbedingt}`;
    };
    const GEGENREGEL = "mjx-container, mjx-container * { font-size: 123% !important; vertical-align: top !important; }";
    const CSS_TEILE = `
      const c = [...document.querySelectorAll("mjx-container mjx-c")].map((e) => (e.getAttribute("class") ?? "").split(/\\s+/).map((k) => /^mjx-c([0-9A-Fa-f]+)$/.exec(k)?.[1]).filter(Boolean)).flat();
      return [...new Set(c)];
    `;
    const ELEMENT_TEILE = `return [...new Set([...document.querySelectorAll("*")].map((e) => e.tagName.toLowerCase()).filter((n) => n.startsWith("mjx-")))];`;
    let formeln: { container: StilContainer[]; regeln: string[] } | null = null;

    await bilanz.punkt("P9", async () => {
      formeln = await messeInstanz();
      const chrome = await oeffneSeiteInChrome(seiteImVault, CHROME_PORT);
      try {
        const v = vergleicheStile(formeln.container, await chrome.cdp.evaluate<StilContainer[]>(stilMessung("mjx-container")));
        // Gegenprobe: eine eingeschleuste Regel muss der Vergleich als Abweichung sehen (sonst misst er nichts).
        await schleuseEin(chrome, GEGENREGEL);
        const kontrolle = vergleicheStile(formeln.container, await chrome.cdp.evaluate<StilContainer[]>(stilMessung("mjx-container")));
        const text = `${chrome.version}; ${zeigeAbweichungen(v)}; Gegenprobe (eingeschleuste Regel): ${kontrolle.abweichungen} Abweichungen`;
        if (v.gepaart === 0 || kontrolle.abweichungen <= v.abweichungen) throw new Vorbedingung(`Messung ungueltig: ${text}`);
        bilanz.record("P9", v.abweichungen === 0 && v.nurA === 0 && v.nurB === 0, text);
      } finally {
        await chrome.stoppe();
      }
    });

    await bilanz.punkt("P10", async () => {
      if (formeln === null) throw new Vorbedingung("P9 hat die Formeln in Obsidian nicht gemessen");
      const alle = formeln.regeln;
      if (alle.length < 20) throw new Vorbedingung(`zu wenige MathJax-Regeln im Stylesheet (${alle.length})`);
      const chrome = await oeffneSeiteInChrome(seiteImVault, CHROME_PORT);
      try {
        const benutzt = new Set(await chrome.cdp.evaluate<string[]>(CSS_TEILE));
        const elemente = new Set(await chrome.cdp.evaluate<string[]>(ELEMENT_TEILE));
        const mitte = Math.floor(alle.length / 2);
        const eins = filterMathCss([alle.join("\n")], benutzt, elemente);
        // Zwei Blaetter, vertauscht uebergeben; ob die Ordnung nach Zeichenfolge sie umstellt, zeigt `umgestellt`.
        const ersteHaelfte = alle.slice(0, mitte).join("\n");
        const zweiteHaelfte = alle.slice(mitte).join("\n");
        const zwei = filterMathCss([zweiteHaelfte, ersteHaelfte], benutzt, elemente);
        const a1 = filterMathCss([ersteHaelfte], benutzt, elemente).css;
        const a2 = filterMathCss([zweiteHaelfte], benutzt, elemente).css;
        const umgestellt = a1 !== "" && a2 !== "" && zwei.css === `${a2}\n${a1}`;
        const ergebnis: string[] = [];
        let abweichungen = 0;
        for (const [name, css] of [["ein Blatt", eins.css], ["zwei Blaetter", zwei.css]] as const) {
          await schleuseEin(chrome, css);
          const v = vergleicheStile(formeln.container, await chrome.cdp.evaluate<StilContainer[]>(stilMessung("mjx-container")));
          await entferne(chrome);
          abweichungen += v.abweichungen + v.nurA + v.nurB;
          ergebnis.push(`${name} (${css.length} Zeichen): ${zeigeAbweichungen(v)}`);
        }
        await schleuseEin(chrome, `${eins.css}\n${GEGENREGEL}`);
        const kontrolle = vergleicheStile(formeln.container, await chrome.cdp.evaluate<StilContainer[]>(stilMessung("mjx-container")));
        const text = `${chrome.version}; ${alle.length} Regeln im Stylesheet, ${benutzt.size} benutzte Zeichen; ${ergebnis.join("; ")}; zwei Blaetter ${umgestellt ? "von der Ordnung umgestellt" : "in der Reihenfolge belassen"}; Gegenprobe: ${kontrolle.abweichungen} Abweichungen`;
        if (kontrolle.abweichungen <= abweichungen / 2) throw new Vorbedingung(`Messung ungueltig (Gegenprobe wirkt nicht): ${text}`);
        bilanz.record("P10", abweichungen === 0, text);
      } finally {
        await chrome.stoppe();
      }
    });

    await bilanz.punkt("P11", async () => {
      const chrome = await oeffneSeiteInChrome(seiteImVault, CHROME_PORT);
      try {
        interface Druck { fehlt?: string; medienDruck: boolean; eigenOffen: boolean; vorfahrenOffen: boolean[]; text: { w: number; h: number }; summary: { w: number; h: number }; inhalt: string; kinder: string[] }
        const messe = async (medium: "screen" | "print"): Promise<Druck> => {
          await chrome.cdp.send("Emulation.setEmulatedMedia", { media: medium });
          const m = await chrome.cdp.evaluate<Druck>(DRUCK_MESSUNG);
          if (m.fehlt) throw new Vorbedingung(`Fixture fehlt in der Seite: ${m.fehlt}`);
          return m;
        };
        const zeige = (m: Druck): string => `Range ${m.text.w}x${m.text.h}, ::details-content ${m.inhalt}, eigenes details ${m.eigenOffen ? "offen" : "zu"}, Vorfahren ${m.vorfahrenOffen.map((o) => (o ? "offen" : "zu")).join("/") || "keine"}`;
        const schirm = await messe("screen");
        const druck = await messe("print");
        if (!druck.medienDruck || schirm.medienDruck) throw new Vorbedingung(`Medienemulation wirkte nicht (print ${druck.medienDruck}, screen ${schirm.medienDruck})`);
        const imPdf = (await gedruckterText(chrome.cdp)).includes("Dieses Feld bleibt, wie es ist.");
        // Gegenprobe: eine Regel, die den Inhalt im Druck versteckt, muss den Text aus dem PDF nehmen (sonst misst das PDF nichts).
        await schleuseEin(chrome, "@media print { details::details-content { content-visibility: hidden !important; } }");
        const versteckt = (await gedruckterText(chrome.cdp)).includes("Dieses Feld bleibt, wie es ist.");
        if (versteckt) throw new Vorbedingung("Gegenprobe: auch mit versteckender Regel steht der Text im PDF; die Messung unterscheidet nichts");
        const sichtbar = imPdf && druck.inhalt === "visible";
        bilanz.record("P11", sichtbar,
          `${chrome.version}; Bildschirm: ${zeige(schirm)}; Druck: ${zeige(druck)}; Text im gedruckten PDF ${imPdf ? "ja" : "NEIN"}, mit versteckender Regel ${versteckt ? "ja" : "nein (Gegenprobe wirkt)"}; ` +
          `Range.getBoundingClientRect trennt Bildschirm und Druck nicht (Bildschirm ${schirm.text.h}, Druck ${druck.text.h} hoch); Kinder des details: ${druck.kinder.join(",")}`);
      } finally {
        await chrome.stoppe();
      }
    });
    await bilanz.punkt("P12", async () => {
      const chrome = await oeffneSeiteInChrome(seiteImVault, CHROME_PORT);
      const aufraeumen: string[] = [];
      try {
        const html = readFileSync(seiteImVault, "utf8");
        const skripte = [...html.matchAll(/<script(?:\s[^>]*)?>([\s\S]*?)<\/script>/g)];
        const skript = skripte[0]?.[1] ?? "";
        const digest = createHash("sha256").update(skript, "utf8").digest("base64");
        const csp = /<meta http-equiv="Content-Security-Policy" content="([^"]*)"/.exec(html)?.[1]?.replace(/&#39;/g, "'") ?? "";
        const inCsp = csp.includes(`script-src 'sha256-${digest}'`);
        // Verletzungen ab dem Laden: der Fuehler steht vor dem Dokument (neu laden), nicht erst danach.
        await chrome.cdp.send("Page.enable");
        await chrome.cdp.send("Page.addScriptToEvaluateOnNewDocument", {
          source: `window.__htVerletzungen = []; document.addEventListener("securitypolicyviolation", (e) => window.__htVerletzungen.push(e.effectiveDirective + " " + e.blockedURI));`,
        });
        const lade = async (url: string): Promise<void> => {
          await chrome.cdp.send("Page.navigate", { url });
          await new Promise((r) => setTimeout(r, 400));
          if ((await pollUntil<boolean>(chrome.cdp, `return document.readyState === "complete" ? true : null;`, 30_000, 200)) === null) throw new Vorbedingung("Seite nicht fertig geladen (30 s)");
          await new Promise((r) => setTimeout(r, 400));
        };
        const ZUSTAND = `
          const t = document.getElementById("werkzeug");
          const main = document.querySelector("main#inhalt");
          return {
            skripte: document.querySelectorAll("script").length,
            verletzungen: window.__htVerletzungen ?? null,
            blockDa: !!t, blockVerborgen: t ? t.hasAttribute("hidden") : null, blockAnzeige: t ? getComputedStyle(t).display : null,
            verborgen: main ? main.querySelectorAll("[hidden]").length : null,
            offen: main ? [...main.querySelectorAll("details")].filter((d) => d.open).length : null,
            zahl: document.getElementById("werkzeug--zahl")?.textContent ?? null,
            feld: document.getElementById("suche")?.value ?? null,
            hervorhebungen: typeof CSS !== "undefined" && CSS.highlights ? CSS.highlights.size : -1,
          };
        `;
        interface Zustand { skripte: number; verletzungen: string[] | null; blockDa: boolean; blockVerborgen: boolean | null; blockAnzeige: string | null; verborgen: number | null; offen: number | null; zahl: string | null; feld: string | null; hervorhebungen: number }
        await lade(pathToFileURL(seiteImVault).href);
        const davor = await chrome.cdp.evaluate<Zustand>(ZUSTAND);
        // Ein Wort, das in einigen, aber nicht in allen Notizen der Seite steht (Notizen ohne Notiz darunter); die Textknoten werden mit Leerzeichen verbunden, damit kein Wort ueber zwei Elemente hinweg entsteht.
        const wort = await chrome.cdp.evaluate<{ wort: string; treffer: number; von: number } | null>(`
          const blaetter = [...document.querySelectorAll("main#inhalt details[data-ht-note]")].filter((d) => !d.querySelector("details[data-ht-note]"));
          const tn = (el) => { const w = document.createTreeWalker(el, NodeFilter.SHOW_TEXT); const s = []; for (let n = w.nextNode(); n; n = w.nextNode()) s.push(n.data); return s.join(" ").toLowerCase(); };
          const texte = blaetter.map((d) => tn(d));
          const zaehl = new Map();
          for (const t of texte) for (const w of new Set(t.match(/[a-zäöüß]{6,}/g) ?? [])) zaehl.set(w, (zaehl.get(w) ?? 0) + 1);
          let best = null;
          for (const [w, n] of zaehl) if (n < texte.length && (best === null || n < best.treffer)) best = { wort: w, treffer: n, von: texte.length };
          return best;
        `);
        if (wort === null) throw new Vorbedingung("kein Wort gefunden, das nur in einem Teil der Notizen steht");
        await chrome.cdp.evaluate<boolean>(`document.getElementById("suche").focus(); return true;`);
        await chrome.cdp.send("Input.insertText", { text: wort.wort });
        await new Promise((r) => setTimeout(r, 300));
        const getippt = await chrome.cdp.evaluate<Zustand>(ZUSTAND);
        const treffer = await chrome.cdp.evaluate<{ sichtbareBlaetter: number; blaetter: number }>(`
          const blaetter = [...document.querySelectorAll("main#inhalt details[data-ht-note]")].filter((d) => !d.querySelector("details[data-ht-note]"));
          return { sichtbareBlaetter: blaetter.filter((d) => !d.closest("[hidden]") && !d.hasAttribute("hidden")).length, blaetter: blaetter.length };
        `);
        for (const art of ["keyDown", "keyUp"]) {
          await chrome.cdp.send("Input.dispatchKeyEvent", { type: art, key: "Escape", code: "Escape", windowsVirtualKeyCode: 27, nativeVirtualKeyCode: 27 });
        }
        await new Promise((r) => setTimeout(r, 300));
        const nachEscape = await chrome.cdp.evaluate<Zustand>(ZUSTAND);

        // Gegenprobe: ein Byte im Skript geaendert (Leerzeichen hinter dem ersten "use strict"), CSP unveraendert: das Skript darf nicht laufen.
        const beschaedigt = html.replace(skript, skript.replace("'use strict';", "'use  strict';"));
        if (beschaedigt === html) throw new Vorbedingung("Gegenprobe: im Skript fand sich kein 'use strict';");
        const ordner = mkdtempSync(join(tmpdir(), "ht-p12-"));
        aufraeumen.push(ordner);
        const gegenDatei = join(ordner, "beschaedigt.html");
        writeFileSync(gegenDatei, beschaedigt);
        await lade(pathToFileURL(gegenDatei).href);
        const gegen = await chrome.cdp.evaluate<Zustand>(ZUSTAND);

        const ok =
          skripte.length === 1 && inCsp &&
          davor.skripte === 1 && (davor.verletzungen?.length ?? -1) === 0 && davor.blockDa && davor.blockVerborgen === false && davor.blockAnzeige !== "none" &&
          getippt.feld === wort.wort && (getippt.verborgen ?? 0) > (davor.verborgen ?? 0) && treffer.sichtbareBlaetter >= 1 && treffer.sichtbareBlaetter < treffer.blaetter &&
          (getippt.zahl ?? "") !== "" && getippt.hervorhebungen === 1 &&
          nachEscape.feld === "" && nachEscape.verborgen === davor.verborgen && nachEscape.offen === davor.offen && nachEscape.hervorhebungen === 0 && (nachEscape.zahl ?? "") === "" &&
          gegen.blockVerborgen === true && (gegen.verletzungen?.length ?? 0) >= 1;
        bilanz.record("P12", ok,
          `${chrome.version}; ${skripte.length} Skript im Text der Seite, SHA-256 ${inCsp ? "steht" : "steht NICHT"} in der CSP (${digest.slice(0, 12)}…, ${skript.length} Zeichen); als file:// ${davor.skripte} Skript, ${davor.verletzungen?.length ?? "?"} CSP-Verletzungen, Werkzeug-Block ${davor.blockVerborgen === false ? `sichtbar (${davor.blockAnzeige})` : "VERBORGEN"}; ` +
          `Wort „${wort.wort}“ (steht in ${wort.treffer} von ${wort.von} Notizen): ausgeblendet ${davor.verborgen} -> ${getippt.verborgen}, sichtbare Notizen ${treffer.sichtbareBlaetter} von ${treffer.blaetter}, Zahl „${getippt.zahl}“, Hervorhebungen ${getippt.hervorhebungen}, offen ${davor.offen} -> ${getippt.offen}; ` +
          `Escape: Feld „${nachEscape.feld}“, ausgeblendet ${nachEscape.verborgen}, offen ${nachEscape.offen}, Hervorhebungen ${nachEscape.hervorhebungen}; Gegenprobe (ein Byte im Skript): Block ${gegen.blockVerborgen ? "verborgen" : "SICHTBAR"}, ${gegen.verletzungen?.length ?? "?"} Verletzung(en) ${gegen.verletzungen?.[0] ?? ""}`);
      } finally {
        await chrome.stoppe();
        for (const ordner of aufraeumen) rmSync(ordner, { recursive: true, force: true });
      }
    });

    await bilanz.punkt("P14", async () => {
      const chrome = await oeffneSeiteInChrome(seiteImVault, CHROME_PORT);
      try {
        const MESSE = `
          const svg = document.querySelector(".mermaid svg");
          if (!svg) return { svg: false };
          const kanten = [...svg.querySelectorAll(".pele-edges path, path.flowchart-link, .edgePaths path")];
          const cs = kanten.map((k) => getComputedStyle(k));
          return {
            svg: true, kanten: kanten.length,
            stroke: [...new Set(cs.map((c) => c.stroke))], breite: [...new Set(cs.map((c) => c.strokeWidth))],
            spitzen: svg.querySelectorAll("marker").length, stylesImSvg: svg.querySelectorAll("style").length,
            grund: getComputedStyle(document.body).backgroundColor,
          };
        `;
        interface Kanten { svg: boolean; kanten?: number; stroke?: string[]; breite?: string[]; spitzen?: number; stylesImSvg?: number; grund?: string }
        const ergebnis: Record<string, Kanten> = {};
        for (const modus of ["light", "dark"]) {
          await chrome.cdp.send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-color-scheme", value: modus }] });
          await new Promise((r) => setTimeout(r, 400));
          ergebnis[modus] = await chrome.cdp.evaluate<Kanten>(MESSE);
        }
        const sichtbar = (k: Kanten): boolean =>
          k.svg && (k.kanten ?? 0) > 0 && (k.stroke ?? []).some((c) => c !== "none" && c !== k.grund) && (k.breite ?? []).some((b) => parseFloat(b) > 0);
        const zeile = (m: string, k: Kanten): string => (k.svg ? `${m}: ${k.kanten} Kanten, Strich ${k.stroke?.join("|")}, Breite ${k.breite?.join("|")}, ${k.spitzen} Spitzen, ${k.stylesImSvg} style im SVG, Grund ${k.grund}` : `${m}: kein Mermaid-SVG auf der Seite`);
        bilanz.record("P14", sichtbar(ergebnis.light) && sichtbar(ergebnis.dark), `${chrome.version}; ${zeile("hell", ergebnis.light)}; ${zeile("dunkel", ergebnis.dark)}`);
      } finally {
        await chrome.stoppe();
      }
    });

    await bilanz.punkt("P13", async () => {
      const css = (p: (typeof THEME_PROBEN)[number]): string =>
        `.theme-light { --background-primary: ${p.hell[0]}; --text-normal: ${p.hell[1]}; }\n.theme-dark { --background-primary: ${p.dunkel[0]}; --text-normal: ${p.dunkel[1]}; }\n`;
      const dateien = THEME_PROBEN.map((p) => ({ pfad: p.pfad, css: css(p), name: p.pfad.startsWith(".obsidian/") ? p.pfad.split("/")[2] : null }));
      const original = await cdp.evaluate<string>(`return await app.vault.adapter.read(${JSON.stringify(EINSTIEG)});`);
      const vorherTheme = await cdp.evaluate<string>(`return app.customCss.theme ?? "";`);
      try {
        await cdp.evaluate<boolean>(`
          const a = app.vault.adapter;
          for (const d of ${JSON.stringify(dateien)}) {
            const ordner = d.pfad.slice(0, d.pfad.lastIndexOf("/"));
            for (const teil of ordner.split("/").map((_, i, alle) => alle.slice(0, i + 1).join("/"))) if (!(await a.exists(teil))) await a.mkdir(teil);
            await a.write(d.pfad, d.css);
            if (d.name) await a.write(ordner + "/manifest.json", JSON.stringify({ name: d.name, version: "1.0.0", minAppVersion: "1.0.0", author: "smoke" }));
          }
          await app.customCss.readThemes();
          app.customCss.setTheme("Smoke Aktiv");
          return true;
        `);
        const aktiv = await pollUntil<boolean>(cdp, `return getComputedStyle(document.body).getPropertyValue("--background-primary").trim().length > 0 && [${JSON.stringify(THEME_PROBEN[1].hell[0])}, ${JSON.stringify(THEME_PROBEN[1].dunkel[0])}].includes(getComputedStyle(document.body).getPropertyValue("--background-primary").trim()) ? true : null;`, 15_000, 300);
        if (aktiv === null) throw new Vorbedingung("das Probe-Theme wurde nicht aktiv (15 s)");

        const exportiere = async (wahl: string | null): Promise<{ hell: [string, string]; dunkel: [string, string] }> => {
          const vorher = await mtime(cdp, AUSGABE_JSON);
          const text = wahl === null ? original : original.replace(/^---\n/, `---\nwebpage-theme: ${JSON.stringify(wahl)}\n`);
          await cdp.evaluate<boolean>(`
            const f = app.vault.getAbstractFileByPath(${JSON.stringify(EINSTIEG)});
            await app.vault.modify(f, ${JSON.stringify(text)});
            await new Promise((r) => setTimeout(r, 600));
            return true;
          `);
          await oeffne(cdp, EINSTIEG);
          if (!(await fuehreAus(cdp, "export-current-note"))) throw new Vorbedingung("export-current-note war nicht verfuegbar");
          await warteAufNeuere(cdp, AUSGABE_JSON, vorher, `Export mit Theme ${wahl ?? "(keins)"}`);
          const chrome = await oeffneSeiteInChrome(seiteImVault, CHROME_PORT);
          try {
            const lies = async (modus: "light" | "dark"): Promise<[string, string]> => {
              await chrome.cdp.send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-color-scheme", value: modus }] });
              return chrome.cdp.evaluate<[string, string]>(`const s = getComputedStyle(document.body); return [s.backgroundColor, s.color];`);
            };
            return { hell: await lies("light"), dunkel: await lies("dark") };
          } finally {
            await chrome.stoppe();
          }
        };

        const ohne = await exportiere(null);
        const zeilen: string[] = [`ohne: hell ${ohne.hell.join(" auf/")}`];
        let ok = true;
        for (const p of THEME_PROBEN) {
          const ist = await exportiere(p.wahl);
          const soll = { hell: [rgb(p.hell[0]), rgb(p.hell[1])], dunkel: [rgb(p.dunkel[0]), rgb(p.dunkel[1])] };
          const passt = JSON.stringify(ist) === JSON.stringify(soll);
          const anders = ist.hell[0] !== ohne.hell[0] && ist.dunkel[0] !== ohne.dunkel[0];
          ok = ok && passt && anders;
          zeilen.push(`${p.art}: ${passt ? "Farben wie die Probe" : `ABWEICHEND ${JSON.stringify(ist)}`}${anders ? "" : ", NICHT vom Standard verschieden"}`);
        }
        bilanz.record("P13", ok, zeilen.join("; "));
      } finally {
        await cdp.evaluate<boolean>(`
          const a = app.vault.adapter;
          await app.vault.modify(app.vault.getAbstractFileByPath(${JSON.stringify(EINSTIEG)}), ${JSON.stringify(original)});
          app.customCss.setTheme(${JSON.stringify(vorherTheme)});
          for (const d of ${JSON.stringify(dateien)}) {
            const ordner = d.pfad.slice(0, d.pfad.lastIndexOf("/"));
            if (await a.exists(ordner)) await a.rmdir(ordner, true);
          }
          await app.customCss.readThemes();
          return true;
        `);
      }
    });

    await bilanz.punkt("P15", async () => {
      const tabelle = "| Persona | Model A 1 | Model A 2 |\n| --- | --- | --- |\n| Ada (young) | yes | no |\n| Bo | skipped | n/a |\n";
      const kopf = "---\nhypertext:\n  version: 1\n  grids:\n    states: { full: [yes], empty: [no], hatched: [skipped], dash: [n/a] }\n    group_columns: header-prefix\n    row_note: parentheses\n---\n\n";
      await schreibeNotiz(cdp, "raster/raster.md", `${kopf}# Raster\n\nProbe Tom &copy 2026.\n\n${tabelle}`);
      await schreibeNotiz(cdp, "nul/nul.md", "# Nul\n\n```\nfi&#0;le:///x\n```\n");
      const raster = await exportiere(cdp, "raster/raster.md", "raster/raster.export.json");
      const nul = await exportiere(cdp, "nul/nul.md", "nul/nul.export.json");
      const chrome = await oeffneSeiteInChrome(join(stagingVaultDir(VAULT_NAME), "raster/raster.html"), CHROME_PORT);
      try {
        const m = await chrome.cdp.evaluate<{ svg: boolean; fill: string; hatch: number; breite: number; zu: boolean; text: string; summary: string | null }>(`
          const svg = document.querySelector(".ht-grid svg");
          const full = svg?.querySelector("rect.ht-grid-full");
          const d = document.querySelector("details.ht-grid-table");
          return { svg: !!svg, fill: full ? getComputedStyle(full).fill : "", hatch: svg?.querySelectorAll("line.ht-grid-hatched").length ?? 0,
            breite: svg?.getBoundingClientRect().width ?? 0, zu: d ? !d.open : false, summary: d?.querySelector("summary")?.textContent ?? null,
            text: [...document.querySelectorAll("p")].map((p) => p.textContent).join(" | ") };
        `);
        await chrome.cdp.evaluate(`document.querySelectorAll("details").forEach((d) => { if (!d.classList.contains("ht-grid-table")) d.open = true; }); return true;`);
        const bild = await chrome.cdp.send("Page.captureScreenshot", { format: "png" });
        writeFileSync(join(env.HT_BILDER ?? tmpdir(), "raster.png"), Buffer.from((bild.result as { data: string }).data, "base64"));
        const ok = raster.ok && m.svg && m.fill !== "none" && m.fill !== "" && m.hatch > 0 && m.breite > 100 && m.zu;
        console.log(`MESSUNG fi&#0;le im Code-Block: ok=${nul.ok}, Befunde ${(nul.findings ?? []).map((f) => f.code).join(",")}`);
        console.log(`MESSUNG decodeEntities: Seitentext ${JSON.stringify(m.text)}, Befunde ${(raster.findings ?? []).map((f) => f.code).join(",")}`);
        bilanz.record("P15", ok, `Export ok=${raster.ok}; SVG ${m.svg}, Breite ${m.breite}, Fläche ${m.fill}, Schraffurlinien ${m.hatch}, Tabelle zu ${m.zu} (${m.summary})`);
      } finally {
        await chrome.stoppe();
      }
    });

    await bilanz.punkt("P16", async () => {
      await cdp.evaluate(`
        const a = app.vault.adapter;
        if (!(await a.exists("paket"))) await a.mkdir("paket");
        return true;
      `);
      for (const name of ["bild.png", "bild.svg", "ton.mp3"]) {
        const bytes = readFileSync(join(FIXTURES_DIR, "beispiel", "medien", name)).toString("base64");
        await cdp.evaluate(`
          const bytes = Uint8Array.from(atob(${JSON.stringify(bytes)}), (c) => c.charCodeAt(0));
          await app.vault.adapter.writeBinary("paket/p-" + ${JSON.stringify(name)}, bytes.buffer);
          await new Promise((r) => setTimeout(r, 500));
          return true;
        `);
      }
      // Eine PDF kommt als Datei ins Paket, und ihr Link führt dorthin. Die Dateiart liest das Plugin am Kopf, eine leere Seite genügt.
      await cdp.evaluate(`
        await app.vault.adapter.write("paket/p-plan.pdf", ${JSON.stringify("%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj\n2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj\n3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 200 200]>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF\n")});
        await new Promise((r) => setTimeout(r, 500));
        return true;
      `);
      await schreibeNotiz(cdp, "paket/paket.md", "---\nhypertext:\n  version: 1\n  output: package\n---\n\n# Paket\n\n![[p-bild.png]]\n\n![[p-bild.svg]]\n\n![[p-ton.mp3]]\n\n![[p-plan.pdf]]\n");
      const erster = await exportiere(cdp, "paket/paket.md", "paket/paket.export.json");
      const liste = await cdp.evaluate<string[]>(`const l = await app.vault.adapter.list("paket/paket-package"); const m = await app.vault.adapter.list("paket/paket-package/media"); return [...l.files, ...m.files];`);
      const chrome = await oeffneSeiteInChrome(join(stagingVaultDir(VAULT_NAME), "paket/paket-package/index.html"), CHROME_PORT);
      let seite: { bilder: number[]; audio: number; srcs: string[]; pdf: string[] };
      try {
        await chrome.cdp.evaluate(`document.querySelectorAll("details").forEach((d) => { d.open = true; }); return true;`);
        await new Promise((r) => setTimeout(r, 1500));
        seite = await chrome.cdp.evaluate(`return { bilder: [...document.querySelectorAll("main img")].map((i) => i.naturalWidth), audio: document.querySelector("audio")?.readyState ?? -1, srcs: [...document.querySelectorAll("main img, main audio")].map((e) => e.getAttribute("src")), pdf: [...document.querySelectorAll("main a[href$='.pdf']")].map((a) => a.getAttribute("href")) };`);
        const bild = await chrome.cdp.send("Page.captureScreenshot", { format: "png" });
        writeFileSync(join(env.HT_BILDER ?? tmpdir(), "paket.png"), Buffer.from((bild.result as { data: string }).data, "base64"));
      } finally {
        await chrome.stoppe();
      }
      const zweiter = await exportiere(cdp, "paket/paket.md", "paket/paket.export.json");
      await cdp.evaluate(`await app.vault.adapter.write("paket/paket-package/index.html", "meins"); return true;`);
      const fremd = await exportiere(cdp, "paket/paket.md", "paket/paket.export.json");
      const bleibt = await cdp.evaluate<string>(`return await app.vault.adapter.read("paket/paket-package/index.html");`);
      const ok = erster.ok && zweiter.ok && !fremd.ok && bleibt === "meins" && seite.bilder.length === 2 && seite.bilder.every((w) => w > 0) && seite.audio >= 1 && seite.srcs.every((s) => s.startsWith("media/"))
        && seite.pdf.length === 1 && liste.includes(`paket/paket-package/${seite.pdf[0]}`);
      bilanz.record("P16", ok, `erster ok=${erster.ok}, Dateien ${liste.join(" ")}; PDF-Link ${seite.pdf.join(" ") || "fehlt"};Bilder ${seite.bilder.join("/")}, audio readyState ${seite.audio}, src ${seite.srcs.join(" ")}; zweiter ok=${zweiter.ok}; fremde index.html: ok=${fremd.ok} (${(fremd.findings ?? []).filter((f) => f.severity === "error").map((f) => f.code).join(",")}), Inhalt "${bleibt}"`);
      await cdp.evaluate(`await app.vault.adapter.rmdir("paket/paket-package", true); return true;`);
    });

    await bilanz.punkt("P18", async () => {
      // Exportiert wird der Ordner ueber eine Einstiegsnotiz OHNE Netzbild: nur sie ist offen. Stuende die Notiz mit den Bildern im Editor, luede Obsidian sie selbst, und die Null gehoerte nicht dem Export.
      // „Zitat“ liegt im selben Ordner und steht deshalb zweimal auf der Seite, als eigener Abschnitt und in „Bericht“. Verliert die eingebettete Notiz ihren Text (Stand 0.9.0), bleibt nur eines uebrig.
      const server = await zaehlserver();
      try {
        await schreibeNotiz(cdp, "netz/Zitat.md", `Zitat davor.\n\n![Boje](${server.url}/boje.png)\n\nZitat danach.\n`);
        await schreibeNotiz(cdp, "netz/Bericht.md", `# Bericht\n\nText davor.\n\n![Leuchtturm](${server.url}/turm.png)\n\n![[Zitat]]\n\nText danach.\n`);
        await schreibeNotiz(cdp, "netz/netz.md", "---\nhypertext:\n  version: 1\n---\n\n# Netz\n\nEinstieg ohne Bild.\n");
        await oeffne(cdp, "netz/netz.md");
        await server.ruhe();
        server.leeren();
        const stand = await exportiere(cdp, "netz/netz.md", "netz/netz.export.json");
        if (!(await server.ruhe(1500, 10_000))) throw new Vorbedingung("am Zaehlserver kam keine Ruhe");
        const imExport = server.jeAdresse();
        server.leeren();
        const seite = await cdp.evaluate<{ davor: number; danach: number; links: string[]; netzbilder: number }>(`
          const doc = new DOMParser().parseFromString(await app.vault.adapter.read("netz/netz.html"), "text/html");
          doc.querySelectorAll("script, style").forEach((e) => e.remove());
          const text = doc.body.textContent;
          return { davor: text.split("Zitat davor.").length - 1, danach: text.split("Zitat danach.").length - 1,
            links: [...new Set([...doc.querySelectorAll("a[href]")].map((a) => a.getAttribute("href")).filter((h) => h.startsWith(${JSON.stringify(server.url)})))],
            netzbilder: [...doc.querySelectorAll("img, source, video, audio")].filter((e) => /^https?:/.test(e.getAttribute("src") ?? e.getAttribute("srcset") ?? "")).length };
        `);
        // Kontrolle: derselbe Aufbau muss zaehlen koennen.
        await oeffneLesemodus(cdp, "netz/Bericht.md");
        await server.ruhe(1500, 10_000);
        const kontrolle = [server.anzahl("/turm.png"), server.anzahl("/boje.png")];
        if (kontrolle.some((n) => n === 0)) throw new Vorbedingung(`die Leseansicht fragte nicht beide Bilder ab (${kontrolle.join("/")}), eine Null im Export belegt dann nichts`);
        const ok = stand.ok && Object.keys(imExport).length === 0 && seite.davor === 2 && seite.danach === 2 && seite.links.length === 2 && seite.netzbilder === 0;
        bilanz.record("P18", ok, `Export ok=${stand.ok}, Anfragen ${JSON.stringify(imExport)}; „Zitat davor“ ${seite.davor}-mal, „Zitat danach“ ${seite.danach}-mal (soll 2); Links ${seite.links.length} (soll 2), Netzbilder ${seite.netzbilder}; Kontrolle Leseansicht ${kontrolle.join("/")}`);
      } finally {
        await server.close();
      }
    });

    await bilanz.punkt("P20", async () => {
      // Jede Form steht einmal in der Notiz und einmal in einer eingebetteten Notiz, jede mit eigener Adresse; offen ist beim Export nur die Einstiegsnotiz ohne Diagramm.
      const server = await zaehlserver();
      try {
        const direkt = DIAGRAMM_FORMEN.map(([name, bau]) => ({ adresse: `/direkt-${name}.png`, text: bau(`${server.url}/direkt-${name}.png`) }));
        const teil = DIAGRAMM_FORMEN.map(([name, bau]) => ({ adresse: `/teil-${name}.png`, text: bau(`${server.url}/teil-${name}.png`) }));
        const formen = [...direkt, ...teil];
        await schreibeNotiz(cdp, "diagramme/Teil.md", `Teil davor.\n\n${teil.map((f) => f.text).join("\n\n")}\n\nTeil danach.\n`);
        await schreibeNotiz(cdp, "diagramme/Bericht.md", `# Bericht\n\nText davor.\n\n\`\`\`mermaid\nflowchart TD\n  H["siehe ${server.url}/nur-text.png"] --> I\n\`\`\`\n\n${direkt.map((f) => f.text).join("\n\n")}\n\n![[Teil]]\n\nText danach.\n`);
        await schreibeNotiz(cdp, "diagramme/diagramme.md", "---\nhypertext:\n  version: 1\n---\n\n# Diagramme\n\nEinstieg ohne Diagramm.\n");
        await oeffne(cdp, "diagramme/diagramme.md");
        await server.ruhe();
        server.leeren();
        const stand = await exportiere(cdp, "diagramme/diagramme.md", "diagramme/diagramme.export.json");
        if (!(await server.ruhe(3000, 20_000))) throw new Vorbedingung("am Zaehlserver kam keine Ruhe");
        const imExport = server.jeAdresse();
        server.leeren();
        const seite = await cdp.evaluate<{ text: string; gezeichnet: number }>(`
          const doc = new DOMParser().parseFromString(await app.vault.adapter.read("diagramme/diagramme.html"), "text/html");
          const gezeichnet = [...doc.querySelectorAll("svg")].filter((e) => e.textContent.includes("nur-text.png")).length;
          doc.querySelectorAll("script, style").forEach((e) => e.remove());
          return { text: doc.body.textContent, gezeichnet };
        `);
        // Kontrolle: je Form eine eigene Notiz in der Leseansicht (in einer langen Notiz zeichnet Obsidian nur, was im Bild steht). Eine Form, die auch dort nichts laedt, ist im Export nicht gemessen.
        const kontrolle: { name: string; eingebettet: boolean; geladen: boolean; gezeichnet: boolean }[] = [];
        for (const f of formen) {
          const name = f.adresse.slice(1, -4);
          const eingebettet = name.startsWith("teil-");
          await schreibeNotiz(cdp, `diagramme/kontrolle/${name}.md`, `${f.text}\n`);
          if (eingebettet) await schreibeNotiz(cdp, `diagramme/kontrolle/${name} Einbettung.md`, `![[${name}]]\n`);
          await oeffneLesemodus(cdp, `diagramme/kontrolle/${name}${eingebettet ? " Einbettung" : ""}.md`);
          for (let i = 0; i < 16 && server.anzahl(f.adresse) === 0; i++) await new Promise((r) => setTimeout(r, 250));
          const gezeichnet = await cdp.evaluate<boolean>(`return !!app.workspace.activeLeaf?.view.containerEl.querySelector(".markdown-reading-view .mermaid svg");`);
          kontrolle.push({ name, eingebettet, geladen: server.anzahl(f.adresse) > 0, gezeichnet });
        }
        // Zweiter Export, nachdem die Leseansicht dieselben Bilder in dieser Sitzung schon geladen hat.
        await oeffne(cdp, "diagramme/diagramme.md");
        await server.ruhe();
        server.leeren();
        const zweiter = await exportiere(cdp, "diagramme/diagramme.md", "diagramme/diagramme.export.json");
        if (!(await server.ruhe(3000, 20_000))) throw new Vorbedingung("am Zaehlserver kam nach dem zweiten Export keine Ruhe");
        const imZweiten = server.jeAdresse();
        const geladen = kontrolle.filter((k) => k.geladen).map((k) => k.name);
        const stumm = kontrolle.filter((k) => !k.geladen).map((k) => `${k.name} (${k.gezeichnet ? "gezeichnet, laedt nicht" : "nicht gezeichnet"})`);
        const alsCode = formen.filter((f) => seite.text.includes(f.adresse)).map((f) => f.adresse.slice(1, -4));
        const fehlt = [...["Text davor.", "Teil davor.", "Teil danach.", "Text danach."].filter((t) => !seite.text.includes(t)), ...geladen.filter((n) => !alsCode.includes(n))];
        const befund = `Export ok=${stand.ok}, Anfragen ${JSON.stringify(imExport)}; zweiter Export nach der Leseansicht ok=${zweiter.ok}, Anfragen ${JSON.stringify(imZweiten)}; ${geladen.length} von ${formen.length} Diagrammen gemessen (die Leseansicht laedt sie); davon im Export nicht als Code: ${fehlt.join(", ") || "keins"}; nicht gemessen: ${stumm.join(", ") || "keins"}; Diagramm mit Adresse als Text gezeichnet ${seite.gezeichnet}-mal`;
        console.log(`MESSUNG P20: ${befund}`);
        if (Object.keys(imExport).length + Object.keys(imZweiten).length === 0 && geladen.length === 0) throw new Vorbedingung("die Leseansicht lud kein einziges Diagramm, eine Null im Export belegt dann nichts");
        bilanz.record("P20", stand.ok && zweiter.ok && Object.keys(imExport).length === 0 && Object.keys(imZweiten).length === 0 && fehlt.length === 0 && seite.gezeichnet === 1, befund);
      } finally {
        await server.close();
      }
    });

    await bilanz.punkt("P19", async () => {
      // Rot an 0.9.0 bei „formel“, „html-kommentar“ und „kommentar“ (in Node gemessen). Je Form ein eigener Ordner: liegen alle in einem, stuende ein Wort einer anderen Notiz auf der Seite.
      const fehler: string[] = [];
      for (const [name, notiz, soll] of ZAUN_FORMEN) {
        const basis = `zaun-${name}/zaun-${name}`;
        await schreibeNotiz(cdp, `${basis}.md`, `---\nhypertext:\n  version: 1\n---\n\n# Zaun ${name}\n\n${notiz}`);
        await oeffne(cdp, `${basis}.md`);
        const stand = await exportiere(cdp, `${basis}.md`, `${basis}.export.json`);
        if (!stand.ok) throw new Vorbedingung(`Export „${name}“ scheiterte`);
        const text = await cdp.evaluate<string>(`
          const doc = new DOMParser().parseFromString(await app.vault.adapter.read(${JSON.stringify(`${basis}.html`)}), "text/html");
          doc.querySelectorAll("script, style").forEach((e) => e.remove());
          return doc.body.textContent.replace(/\\s+/g, " ");
        `);
        if (!text.includes(`Zaun ${name}`)) throw new Vorbedingung(`auf der Seite steht nicht die Notiz „${name}“`);
        const fehlt = soll.filter((t) => !text.includes(t));
        if (fehlt.length > 0 || /EXPORTCODE\d|verborgen/.test(text)) fehler.push(`${name}: fehlt ${fehlt.join(", ") || "nichts"}`);
      }
      bilanz.record("P19", fehler.length === 0, `${ZAUN_FORMEN.length} Formen, falsch ${fehler.length}${fehler.length > 0 ? `: ${fehler.join(" | ")}` : ""}`);
    });

  } finally {
    await zustand.schliesse();
    if (istAbgebrochen()) return;
    cdp.close();
  }

  if (konsole.length) {
    console.log(`\nKonsole des Prueflings (${konsole.length}):`);
    for (const z of konsole.slice(0, 20)) console.log(`  ${z}`);
  }

  bilanz.abschluss();
}

async function main(): Promise<void> {
  const args = parseArgs(argv.slice(2));
  if (args.has("list")) return zeigeVertrag();

  const portText = args.value("port") ?? env.CDP_PORT;
  if (!portText || !Number.isInteger(Number(portText))) {
    throw new Error("--port <port> fehlt (oder CDP_PORT). Kein Default: 9222 ist die regulaere Instanz.");
  }
  PORT = Number(portText);
  const chromePort = args.value("chrome-port") ?? env.HT_CHROME_PORT;
  if (chromePort !== undefined && chromePort !== "") {
    if (!Number.isInteger(Number(chromePort)) || Number(chromePort) === PORT || Number(chromePort) === 9222) throw new Error("--chrome-port muss eine ganze Zahl sein, nicht 9222 und nicht der Port der Zweitinstanz.");
    CHROME_PORT = Number(chromePort);
  }

  if (args.has("setup")) return setup();

  if (!existsSync(join(REPO_ROOT, "main.js"))) {
    throw new Error("main.js fehlt — erst `npm run build`.");
  }
  await lauf(args.has("gegenprobe"));
}

runDriver(main);
