/**
 * Aufnahmen fuer die Store-Bilder und den README-Clip: dunkel, am Desktop und am Telefon. Die README-Bilder bleiben bei `shots.ts`.
 * Vertrag: `docs/images/README.md` § Store listing. Gemeinsame Schritte (dunkel, Herkunft, Bild samt JSON, Sequenz): `tools/obsidian-cdp/`
 * im Dach. Alles an der exportierten Seite steht in `listing-seite.ts`.
 *
 * ```bash
 * npm run build && npm run shots -- --setup
 * # Zweitinstanz mit eigenem Profil und Port, Lock holen, Arbeitsbaum committet (Dach: tools/obsidian-cdp/messlauf.sh mit RUNNER=listing)
 * npm run listing -- --port <port> [--only ordner-zu-seite,vorher] [--chrome-port 9844]
 * npm run listing -- --list
 * ```
 *
 * Jede Seite im Bild ist die HTML-Datei, die derselbe Lauf unmittelbar davor exportiert hat, als `file://` in headless Chrome. Fuer die
 * Dauer des Laufs liegt im Staging-Vault nur das Beispiel aus `docs/images/fixture/listing/`; der vorige Inhalt kommt danach zurueck.
 * Ein Motiv, dessen Meldung, Datei, Treffer oder Element fehlt, ist rot und schreibt kein Bild.
 */
import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { argv, cwd, env, exit } from "node:process";

import { type Cdp, attachTo, bereiteInstanzVor, closeExtraLeaves, installiereAbbruch, ladePluginNeu, mitAufraeumen, openExisting, pollUntil, requireVisible } from "../../../tools/obsidian-cdp/cdp.js";
import { mobilAus, mobilEin } from "../../../tools/obsidian-cdp/chat-layout.js";
import { dunkelBereit, herkunftAus, nimmMotiv, schriftAn, type Herkunft, type Motiv } from "../../../tools/obsidian-cdp/listing.js";
import type { Schritt, SequenzErgebnis } from "../../../tools/obsidian-cdp/sequenz.js";
import { aufnehmen, ergebnisSchreiben } from "../../../tools/obsidian-cdp/sequenz-aufnahme.js";
import { setWindowSize, type Rect } from "../../../tools/obsidian-cdp/shot.js";
import { requireEigenerBuild, stagingVaultDir } from "../../../tools/obsidian-cdp/vault.js";
import { CHROME_PORT_STANDARD, oeffneSeiteInChrome, type ChromeSeite } from "./gui-smoke-live.js";
import { ladeSeite, pruefeSuche, REZEPT, SEITEN_MOTIVE, seitenSchritte, SEQUENZ, SUCHWORT, TELEFON } from "./listing-seite.js";

const PLUGIN_ID = "hypertext-exporter";
/** Derselbe Staging-Vault wie bei `shots.ts` und dem GUI-Smoke, nie der Vault `hypertext-exporter` (private Daten). */
const VAULT_NAME = `${PLUGIN_ID}-smoke`;
const OUT_DIR = "out/listing";
const FIXTURE = "docs/images/fixture/listing/notes";

const ORDNER = "Family Recipes";
const ENTRY = `${ORDNER}/${ORDNER}.md`;
const HTML = `${ORDNER}/${ORDNER}.html`;
const ERGEBNIS_JSON = `${ORDNER}/${ORDNER}.export.json`;
const MELDUNG = `Page saved: ${HTML}`;
const BEFEHL = "Export current note as HTML page";
/** Eingabe in der Befehlspalette. */
const ABFRAGE = "current note html";
/** Die Eintraege, die im Dateibaum ganz zu sehen sein muessen. */
const BAUM = [ORDNER, `${ORDNER}/Baking`, `${ORDNER}/Baking/Apple pie.md`, `${ORDNER}/Baking/Lemon cake.md`, `${ORDNER}/Dinner`, `${ORDNER}/Dinner/Soup.md`, `${ORDNER}/Dinner/Pasta.md`];

/** Zoom der Obsidian-Haelfte im Clip: damit steht auch die Schrift des Dateibaums (13 px) ueber 26 px. */
const ZOOM_CLIP = 1.1;
const ZOOM_BAUM = 1.5;
const APP_EINSTELLUNGEN = ["cssTheme", "theme", "showRibbon", "showInlineTitle", "propertiesInDocument"];

const sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));
const q = (wert: unknown): string => JSON.stringify(wert);
const PLUGIN = `app.plugins.plugins[${q(PLUGIN_ID)}]`;
const flag = (name: string): string | undefined => {
  const i = argv.indexOf(name);
  return i >= 0 ? argv[i + 1] : undefined;
};

async function diagnose(cdp: Cdp): Promise<string> {
  const ordner = env["LISTING_DIAGNOSE"] ?? join(cwd(), OUT_DIR);
  mkdirSync(ordner, { recursive: true });
  const pfad = join(ordner, "zustand-unbekannt.html");
  writeFileSync(pfad, await cdp.evaluate<string>("return document.body.outerHTML;").catch((e: unknown) => String(e)));
  return pfad;
}

async function warte<T>(cdp: Cdp, ausdruck: string, was: string, ms = 20_000): Promise<T> {
  const wert = await pollUntil<T>(cdp, `const w = await (async () => (${ausdruck}))(); return w ? w : null;`, ms, 100);
  if (wert === null) throw new Error(`${was} (Fenster: ${await diagnose(cdp)})`);
  return wert;
}

// ---------------------------------------------------------------------------
// Vault: nur das Beispiel, danach alles wie vorher
// ---------------------------------------------------------------------------

/** Alle Dateien und Ordner unter `wurzel`, relativ, ohne `.obsidian` und Papierkorb. */
function bestand(wurzel: string): string[] {
  return (readdirSync(wurzel, { recursive: true }) as string[]).filter((p) => !p.startsWith(".obsidian") && !p.startsWith(".trash")).sort();
}

const oberste = (vault: string): string[] => readdirSync(vault).filter((n) => n !== ".obsidian" && n !== ".trash");

/** Den Inhalt des Vaults beiseitelegen und das Beispiel hineinkopieren; liefert den Ablageordner. */
async function beispielEinlegen(cdp: Cdp, vault: string): Promise<string> {
  const ablage = mkdtempSync(join(tmpdir(), "ht-listing-vault-"));
  for (const n of oberste(vault)) cpSync(join(vault, n), join(ablage, n), { recursive: true });
  console.log(`  Vault-Inhalt beiseitegelegt: ${ablage}`);
  for (const n of oberste(vault)) rmSync(join(vault, n), { recursive: true, force: true });
  cpSync(join(cwd(), FIXTURE), vault, { recursive: true });
  const dateien = bestand(join(cwd(), FIXTURE)).filter((p) => p.includes("."));
  await warte(cdp, `${q(dateien)}.every((p) => app.vault.getAbstractFileByPath(p))`, "Obsidian sieht die Beispieldateien nicht", 30_000);
  await warte(cdp, `app.metadataCache.getFileCache(app.vault.getAbstractFileByPath(${q(ENTRY)}))?.frontmatter?.hypertext`, "Obsidian kennt die Bauanleitung der Einstiegsnotiz nicht", 30_000);
  const fremd = await cdp.evaluate<string[]>(`return app.vault.getMarkdownFiles().map((f) => f.path).filter((p) => !p.startsWith(${q(`${ORDNER}/`)}));`);
  if (fremd.length > 0) await warte(cdp, `app.vault.getMarkdownFiles().every((f) => f.path.startsWith(${q(`${ORDNER}/`)}))`, `Obsidian sieht noch die alten Notizen (${fremd[0]})`, 30_000);
  return ablage;
}

function vaultZuruecklegen(vault: string, ablage: string): void {
  const soll = bestand(ablage);
  for (const n of oberste(vault)) rmSync(join(vault, n), { recursive: true, force: true });
  for (const n of readdirSync(ablage)) cpSync(join(ablage, n), join(vault, n), { recursive: true });
  if (q(bestand(vault)) !== q(soll)) throw new Error(`der Vault-Inhalt ist nicht vollstaendig zurueck; er liegt noch in ${ablage}`);
  rmSync(ablage, { recursive: true, force: true });
}

// ---------------------------------------------------------------------------
// Fenster
// ---------------------------------------------------------------------------

/** Fenster in Fensterpixeln setzen; wirft, wenn der Renderer das Mass mit diesem Zoom nicht zeigt. */
async function fenster(cdp: Cdp, breite: number, hoehe: number, zoom: number): Promise<void> {
  await dunkelBereit(cdp, { zoom, hinweise: true });
  await cdp.evaluate(`window.require("electron").remote.getCurrentWindow().setMinimumSize(200, 200); return true;`);
  await setWindowSize(cdp, breite, hoehe);
  const ist = await cdp.evaluate<{ w: number; h: number }>("return { w: window.innerWidth, h: window.innerHeight };");
  if (Math.abs(ist.w * zoom - breite) > 3 || Math.abs(ist.h * zoom - hoehe) > 3) throw new Error(`Fenster ${Math.round(ist.w * zoom)} x ${Math.round(ist.h * zoom)} statt ${breite} x ${hoehe}`);
}

/** Linke Leiste mit aufgeklapptem Beispielordner. */
async function dateibaum(cdp: Cdp, breite: number | null): Promise<void> {
  await cdp.evaluate(`
    app.workspace.leftSplit.expand();
    ${breite === null ? "" : `app.workspace.leftSplit.setSize(${breite});`}
    const blatt = app.workspace.getLeavesOfType("file-explorer")[0];
    if (!blatt) return false;
    app.workspace.revealLeaf(blatt);
    await new Promise((r) => setTimeout(r, 500));
    for (const p of ${q(BAUM)}) blatt.view.fileItems[p]?.setCollapsed?.(false);
    await new Promise((r) => setTimeout(r, 600));
    return true;
  `);
}

/** Jeder Baum-Eintrag steht ungekuerzt und ganz in `box` (CSS-Pixel); der Vault-Name liegt ausserhalb. */
async function pruefeBaum(cdp: Cdp, box: Rect): Promise<void> {
  const fehler = await cdp.evaluate<string | null>(`
    const drin = (r) => r.width > 1 && r.height > 1 && r.left >= ${box.x - 1} && r.right <= ${box.x + box.width + 1} && r.top >= ${box.y - 1} && r.bottom <= ${box.y + box.height + 1};
    for (const p of ${q(BAUM)}) {
      const e = [...document.querySelectorAll(".nav-folder-title, .nav-file-title")].find((x) => x.getAttribute("data-path") === p);
      if (!e || !e.checkVisibility()) return "der Eintrag " + p + " fehlt im Dateibaum";
      if (!drin(e.getBoundingClientRect())) return "der Eintrag " + p + " liegt nicht ganz im Ausschnitt";
      const t = e.querySelector(".nav-folder-title-content, .nav-file-title-content");
      if (t && t.scrollWidth > t.clientWidth + 1) return "der Name von " + p + " ist im Dateibaum abgeschnitten";
    }
    const name = document.querySelector(".workspace-sidedock-vault-profile");
    if (name && name.checkVisibility()) {
      const r = name.getBoundingClientRect();
      if (r.top < ${box.y + box.height} && r.left < ${box.x + box.width} && r.right > ${box.x}) return "der Vault-Name liegt im Ausschnitt";
    }
    return null;
  `);
  if (fehler) throw new Error(fehler);
}

async function rechteck(cdp: Cdp, ausdruck: string, was: string): Promise<Rect> {
  return warte<Rect>(cdp, `(() => { const e = ${ausdruck}; if (!e || !e.checkVisibility()) return null; const r = e.getBoundingClientRect(); return r.width > 1 && r.height > 1 ? { x: r.x, y: r.y, width: r.width, height: r.height } : null; })()`, `${was} fehlt`);
}

// ---------------------------------------------------------------------------
// Export
// ---------------------------------------------------------------------------

const MELDUNG_DA = `[...document.querySelectorAll(".notice")].find((n) => n.textContent.trim() === ${q(MELDUNG)})`;

/** Ergebnis dieses Laufs wegraeumen und die Uhr der Meldung stellen; liefert den Startzeitpunkt. */
async function vorExport(cdp: Cdp, vault: string): Promise<number> {
  for (const p of [HTML, ERGEBNIS_JSON]) rmSync(join(vault, p), { force: true });
  await warte(cdp, `!app.vault.getAbstractFileByPath(${q(HTML)})`, "Obsidian sieht die alte Seite noch");
  await cdp.evaluate(`
    for (const n of document.querySelectorAll(".notice")) n.remove();
    const lauf = window.__listing = { start: null, ende: null };
    const wache = new MutationObserver(() => {
      if (${MELDUNG_DA}) { lauf.ende = performance.now(); wache.disconnect(); }
    });
    wache.observe(document.body, { childList: true, subtree: true, characterData: true });
    return true;
  `);
  return Date.now();
}

/** Auf „Page saved“ warten und pruefen, dass Seite und Ergebnisdatei aus diesem Lauf stammen, ohne Fehler und ohne Warnung. */
async function exportBelegt(cdp: Cdp, vault: string, seit: number): Promise<void> {
  await warte(cdp, `window.__listing?.ende`, `die Meldung "${MELDUNG}" blieb aus`, 60_000);
  for (const p of [HTML, ERGEBNIS_JSON]) {
    const pfad = join(vault, p);
    if (!existsSync(pfad)) throw new Error(`die exportierte Datei ${p} fehlt`);
    if (statSync(pfad).mtimeMs < seit - 1000) throw new Error(`${p} stammt nicht aus diesem Lauf`);
  }
  const ergebnis = JSON.parse(readFileSync(join(vault, ERGEBNIS_JSON), "utf-8")) as { ok: boolean; findings: { severity: string; code: string }[] };
  const stoerend = ergebnis.findings.filter((f) => f.severity !== "info");
  if (!ergebnis.ok || stoerend.length > 0) throw new Error(`der Export des Beispiels hat Fehler oder Warnungen: ${stoerend.map((f) => f.code).join(", ") || "ok=false"}`);
}

async function exportPerBefehl(cdp: Cdp, vault: string): Promise<void> {
  if (!(await openExisting(cdp, ENTRY, "preview"))) throw new Error(`${ENTRY} liess sich nicht oeffnen`);
  const seit = await vorExport(cdp, vault);
  const ok = await cdp.evaluate<boolean>(`return app.commands.executeCommandById(${q(`${PLUGIN_ID}:export-current-note`)}) === true;`);
  if (!ok) throw new Error("der Befehl export-current-note fehlt");
  await exportBelegt(cdp, vault, seit);
}

// ---------------------------------------------------------------------------
// Chrome
// ---------------------------------------------------------------------------

/** Headless Chrome mit der eben exportierten Seite; beendet wird genau dieser Prozess (eigenes Wegwerfprofil). */
class Browser {
  private seite: ChromeSeite | null = null;
  private dir: string | null = null;
  constructor(private port: number) {}

  async oeffne(vault: string): Promise<Cdp> {
    const quelle = join(vault, HTML);
    if (!existsSync(quelle)) throw new Error(`die exportierte Datei ${HTML} fehlt`);
    this.dir ??= mkdtempSync(join(tmpdir(), "ht-listing-seite-"));
    const datei = join(this.dir, "family-recipes.html");
    writeFileSync(datei, readFileSync(quelle));
    if (!this.seite) {
      this.seite = await oeffneSeiteInChrome(datei, this.port);
      console.log(`  Chrome: ${this.seite.version}`);
    }
    return this.seite.cdp;
  }

  async schliesse(): Promise<void> {
    if (this.seite) await this.seite.stoppe();
    this.seite = null;
    if (this.dir) rmSync(this.dir, { recursive: true, force: true });
    this.dir = null;
  }
}

// ---------------------------------------------------------------------------
// Sequenz: Befehl in Obsidian, harter Schnitt, Suche in der exportierten Seite
// ---------------------------------------------------------------------------

type Aufnahme = SequenzErgebnis & { daten: Buffer[] };

function masse(png: Buffer): string {
  return `${png.readUInt32BE(16)} x ${png.readUInt32BE(20)}`;
}

/** Zwei Aufnahmen hintereinanderhaengen: Zeiten versetzt, Dateien der zweiten umbenannt. */
function verbinden(a: Aufnahme, b: Aufnahme): Aufnahme {
  const soll = `${SEQUENZ.breite * SEQUENZ.dichte} x ${SEQUENZ.hoehe * SEQUENZ.dichte}`;
  const anders = [...a.daten, ...b.daten].find((d) => masse(d) !== soll);
  if (anders) throw new Error(`ein Bild der Sequenz hat ${masse(anders)} statt ${soll} Pixel`);
  const versatz = a.dauer;
  const schritte = a.log.trim().split("\n").length;
  const zweite = b.bilder.map((bild, i) => ({ ...bild, datei: `seite-${String(i).padStart(3, "0")}.png`, t: Number((bild.t + versatz).toFixed(3)), schritt: bild.schritt < 0 ? bild.schritt : bild.schritt + schritte }));
  const log = a.log + b.log.trim().split("\n").map((z) => { const e = JSON.parse(z) as { t: number }; return `${JSON.stringify({ ...e, t: Number((e.t + versatz).toFixed(3)) })}\n`; }).join("");
  return { ...a, dauer: versatz + b.dauer, bilder: [...a.bilder, ...zweite], daten: [...a.daten, ...b.daten], log, messung: { bilder: a.bilder.length + b.bilder.length, erstes_bild_der_seite: a.bilder.length } };
}

async function sequenz(cdp: Cdp, vault: string, browser: Browser, herkunft: Herkunft): Promise<string> {
  const ziel = join(OUT_DIR, SEQUENZ.name);
  rmSync(ziel, { recursive: true, force: true });
  await fenster(cdp, SEQUENZ.breite, SEQUENZ.hoehe + 120, ZOOM_CLIP);
  await cdp.evaluate(`
    document.querySelector(".prompt input") && document.body.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
    app.workspace.rightSplit.expand();
    app.workspace.rightSplit.setSize(250);
    app.workspace.rightSplit.collapse();
    return true;
  `);
  await closeExtraLeaves(cdp);
  if (!(await openExisting(cdp, ENTRY, "preview"))) throw new Error(`${ENTRY} liess sich nicht oeffnen`);
  await dateibaum(cdp, 180);
  await sleep(600);

  const zoom = ZOOM_CLIP;
  const box: Rect = { x: 0, y: 0, width: SEQUENZ.breite / zoom, height: SEQUENZ.hoehe / zoom };
  await pruefeBaum(cdp, box);
  /** CSS-Pixel -> `[x, y, Breite, Hoehe]` in Bildpixeln der Sequenz (fuer `schritte` in clipwerk). */
  const bildpx = (r: Rect, faktor: number): number[] => [r.x, r.y, r.width, r.height].map((n) => Math.round(n * faktor * SEQUENZ.dichte));
  const drin = (r: Rect, was: string): Rect => {
    if (r.x < -1 || r.y < -1 || r.x + r.width > box.width + 1 || r.y + r.height > box.height + 1) throw new Error(`${was} liegt nicht ganz im Ausschnitt`);
    return r;
  };
  const stellen: Record<string, number[]> = {};
  const klicks: { key: string; x: number; y: number }[] = [];
  let seit = 0;
  let schriftObsidian = 0;
  const eintrag = `document.querySelector(".prompt .suggestion-item.is-selected")`;
  const schritte: Schritt[] = [
    {
      key: "Mod+P", kind: "key", target: "palette", halt: 0.6,
      aktion: async () => {
        await cdp.evaluate(`app.commands.executeCommandById("command-palette:open"); return true;`);
        await warte(cdp, `document.querySelector(".prompt input") === document.activeElement`, "die Befehlspalette oeffnet sich nicht");
        await cdp.send("Input.insertText", { text: ABFRAGE });
        await warte(cdp, `${eintrag}?.textContent.includes(${q(BEFEHL)})`, `in der Befehlspalette steht "${BEFEHL}" nicht an erster Stelle`);
        const zeile = drin(await rechteck(cdp, eintrag, "die Zeile der Befehlspalette"), "die Zeile der Befehlspalette");
        stellen["befehl"] = bildpx(zeile, zoom);
        schriftObsidian = (await schriftAn(cdp, ".prompt .suggestion-item.is-selected")) * zoom;
      },
    },
    {
      key: "Export", kind: "key", target: "befehl", halt: 0,
      aktion: async () => {
        const r = await rechteck(cdp, eintrag, "die Zeile der Befehlspalette");
        klicks.push({ key: "Export", x: Number(((r.x + r.width / 2) / box.width).toFixed(4)), y: Number(((r.y + r.height / 2) / box.height).toFixed(4)) });
        seit = await vorExport(cdp, vault);
        await cdp.evaluate(`window.__listing.start = performance.now(); ${eintrag}.click(); return true;`);
      },
    },
    {
      key: "saved", kind: "key", target: "meldung", halt: 1,
      aktion: async () => {
        await exportBelegt(cdp, vault, seit);
        await warte(cdp, `document.querySelector(".ht-findings-summary")?.checkVisibility() && document.querySelector(".ht-findings-summary").textContent.startsWith("0 errors, 0 warnings")`, "das Panel Findings zeigt nicht „0 errors, 0 warnings“");
        await sleep(400);
        stellen["meldung"] = bildpx(drin(await rechteck(cdp, MELDUNG_DA, `die Meldung "${MELDUNG}"`), "die Meldung"), zoom);
        stellen["findings"] = bildpx(drin(await rechteck(cdp, `document.querySelector(".ht-findings-summary")`, "die Zusammenfassung der Befunde"), "die Zusammenfassung der Befunde"), zoom);
      },
    },
  ];
  const dpr = await cdp.evaluate<number>("return window.devicePixelRatio;");
  const herk: Record<string, unknown> = { ...herkunft, license: "AGPL-3.0-or-later", theme: "Standard dunkel (Obsidian), Seite im dunklen Schema", zoom, inhalt: `Fixture ${FIXTURE}`, stellen, klicks };
  const obsidian = await aufnehmen(cdp, SEQUENZ.name, schritte, {
    outDir: ziel, modus: "schritt", clip: { x: 0, y: 0, width: SEQUENZ.breite, height: SEQUENZ.hoehe }, scale: (SEQUENZ.dichte * zoom) / dpr, anschlag: 0.1, vorhalt: 1, herkunft: herk,
  });
  const start = await cdp.evaluate<number | null>(`const l = window.__listing; return l?.ende && l?.start ? Math.round(l.ende - l.start) : null;`);
  if (start === null) throw new Error("die Wartezeit des Exports ist nicht gemessen");
  obsidian.herkunft["wartezeit_ms"] = start;

  // Harter Schnitt: die eben geschriebene Datei im Browser.
  const chrome = await browser.oeffne(vault);
  await ladeSeite(chrome, { breite: SEQUENZ.breite, hoehe: SEQUENZ.hoehe, skript: true });
  const seite = await aufnehmen(chrome, SEQUENZ.name, seitenSchritte(chrome), {
    outDir: ziel, modus: "schritt", clip: { x: 0, y: 0, width: SEQUENZ.breite, height: SEQUENZ.hoehe }, scale: SEQUENZ.dichte, anschlag: 0.16, vorhalt: 1.2, herkunft: {},
  });
  // Das letzte Bild: Suchfeld, Trefferzahl, Titel und erste Zeile des Rezepts ganz im Fenster.
  const befund = await pruefeSuche(chrome);
  stellen["suchfeld"] = bildpx(befund.suchfeld, 1);
  const unten = befund.zeile.y + befund.zeile.height;
  stellen["suche_bis_rezept"] = bildpx({ x: Math.min(befund.titel.x, befund.zeile.x), y: 0, width: Math.max(befund.titel.width, befund.zeile.width), height: unten }, 1);
  stellen["rezept"] = bildpx({ x: befund.titel.x, y: befund.titel.y, width: befund.titel.width, height: unten - befund.titel.y }, 1);

  const schriftSeite = await schriftAn(chrome, "main#inhalt p");
  const schrift_px = Number(Math.min(schriftObsidian, schriftSeite).toFixed(2));
  // Fenster im Clip hoechstens 1728 x 688 (clipwerk, Referenz Plugin-Stuecke).
  const imClip = schrift_px * SEQUENZ.dichte * Math.min(1728 / (SEQUENZ.breite * SEQUENZ.dichte), 688 / (SEQUENZ.hoehe * SEQUENZ.dichte));
  if (imClip < 26) throw new Error(`die Schrift der Hauptstelle haette im Clip ${imClip.toFixed(1)} px, mindestens 26`);
  return ergebnisSchreiben(ziel, { ...verbinden(obsidian, seite), schrift_px, dichte: SEQUENZ.dichte } as Aufnahme);
}

// ---------------------------------------------------------------------------
// Standbilder aus Obsidian
// ---------------------------------------------------------------------------

/** Der Ordner mit den Rezepten im Dateibaum. */
const vorher: Motiv<Cdp> = {
  name: "vorher", mobil: false, hauptstelle: ".nav-file-title-content",
  async run(cdp) {
    await fenster(cdp, 800, 720, ZOOM_BAUM);
    await closeExtraLeaves(cdp);
    await dateibaum(cdp, 240);
    const baum = await rechteck(cdp, `document.querySelector(".nav-files-container")`, "der Dateibaum");
    const unten = await warte<number>(cdp, `Math.max(...[...document.querySelectorAll(".nav-files-container .nav-file-title")].filter((e) => e.checkVisibility()).map((e) => e.getBoundingClientRect().bottom))`, "der Dateibaum ist leer");
    const box = { x: baum.x, y: baum.y, width: baum.width, height: unten + 10 - baum.y };
    await pruefeBaum(cdp, box);
    return box;
  },
};

const vorherMobil: Motiv<Cdp> = {
  name: "vorher-mobil", mobil: true, hauptstelle: ".nav-file-title-content",
  async run(cdp) {
    await cdp.evaluate(`app.workspace.rightSplit.collapse(); return true;`);
    await dateibaum(cdp, null);
    await sleep(600);
    const fehlt = await cdp.evaluate<string[]>(`
      return ${q(BAUM)}.filter((p) => ![...document.querySelectorAll(".nav-folder-title, .nav-file-title")].some((e) => {
        const r = e.getBoundingClientRect();
        return e.getAttribute("data-path") === p && e.checkVisibility() && r.height > 1 && r.left >= 0 && r.right <= window.innerWidth + 1 && r.bottom <= window.innerHeight;
      }));
    `);
    if (fehlt.length > 0) throw new Error(`im Dateibaum am Telefon fehlt: ${fehlt.join(", ")}`);
    return TELEFON;
  },
};

// ---------------------------------------------------------------------------
// Lauf
// ---------------------------------------------------------------------------

const DESKTOP = SEITEN_MOTIVE.filter((m) => !m.mobil).map((m) => m.name);
const MOBIL = SEITEN_MOTIVE.filter((m) => m.mobil).map((m) => m.name);
const NAMEN = [SEQUENZ.name, vorher.name, ...DESKTOP, ...MOBIL, vorherMobil.name];

async function main(): Promise<void> {
  if (argv.includes("--list")) {
    console.log(`Clip: ${SEQUENZ.name} (Suchwort "${SUCHWORT}", Rezept "${REZEPT}")\nDesktop: ${[vorher.name, ...DESKTOP].join(",")}\nTelefon: ${[...MOBIL, vorherMobil.name].join(",")}`);
    return;
  }
  const port = Number(flag("--port"));
  if (!Number.isInteger(port) || port < 1024 || port > 65535 || port === 9222) throw new Error("--port <1024-65535> ist Pflicht (Port der eigenen Zweitinstanz, nie 9222).");
  const chromePort = Number(flag("--chrome-port") ?? CHROME_PORT_STANDARD);
  if (!Number.isInteger(chromePort) || chromePort === 9222 || chromePort === port) throw new Error("--chrome-port muss eine ganze Zahl sein, nicht 9222 und nicht der Port der Zweitinstanz.");
  const nur = flag("--only")?.split(",");
  const unbekannt = (nur ?? []).filter((n) => !NAMEN.includes(n));
  if (unbekannt.length > 0) throw new Error(`Unbekanntes Motiv ${unbekannt.join(", ")}; bekannt: ${NAMEN.join(", ")}`);
  const dran = NAMEN.filter((n) => !nur || nur.includes(n));
  const vault = stagingVaultDir(VAULT_NAME);
  if (!existsSync(join(vault, ".obsidian"))) throw new Error(`${vault} fehlt: erst npm run shots -- --setup`);
  requireEigenerBuild(join(vault, ".obsidian", "plugins", PLUGIN_ID, "main.js"), join(cwd(), "main.js"));

  const haenge = async (): Promise<Cdp> => {
    const c = await attachTo("workspace", port, VAULT_NAME);
    if (!c) throw new Error(`Kein Obsidian-Fenster mit dem Vault "${VAULT_NAME}" auf Port ${port}.`);
    await requireVisible(c);
    console.log(`Instanz: ${(await bereiteInstanzVor(c, { pluginIds: [PLUGIN_ID], nurVault: VAULT_NAME, sprache: "en" })).hinweis}`);
    return c;
  };

  installiereAbbruch();
  let cdp = await haenge();
  // Vor dem ersten Schreiben: der Commit muss den Stand beschreiben.
  const herkunft = await herkunftAus(cdp, cwd(), PLUGIN_ID);
  const neu = await ladePluginNeu(cdp, PLUGIN_ID, { repoMainJs: join(cwd(), "main.js") });
  if (!neu.geladen || !neu.aktuell) throw new Error(neu.hinweis);
  const appVorher = await cdp.evaluate<[string, unknown][]>(`return ${q(APP_EINSTELLUNGEN)}.map((k) => [k, app.vault.getConfig(k)]);`);
  const zielVorher = await cdp.evaluate<string>(`return ${PLUGIN}.settings.destination;`);
  const browser = new Browser(chromePort);
  let ablage: string | null = null;
  let mobil = false;
  let fehler = 0;

  await mitAufraeumen(async () => {
    await cdp.evaluate(`
      app.vault.setConfig("showRibbon", false);
      app.vault.setConfig("showInlineTitle", false);
      app.vault.setConfig("propertiesInDocument", "hidden");
      ${PLUGIN}.settings.destination = "besideNote";
      return true;
    `);
    ablage = await beispielEinlegen(cdp, vault);
    await dunkelBereit(cdp, { hinweise: true });
    let exportiert = false;
    for (const name of dran) {
      try {
        const seitenMotiv = SEITEN_MOTIVE.find((m) => m.name === name);
        if (name !== SEQUENZ.name) for (const endung of ["png", "json"]) rmSync(join(OUT_DIR, `${name}.${endung}`), { force: true });
        if (name === SEQUENZ.name) {
          console.log(`  ✓ ${await sequenz(cdp, vault, browser, herkunft)}`);
          exportiert = true;
          continue;
        }
        if (seitenMotiv) {
          if (!exportiert) { await exportPerBefehl(cdp, vault); exportiert = true; }
          const chrome = await browser.oeffne(vault);
          console.log(`  ✓ ${await nimmMotiv(chrome, seitenMotiv.motiv, { outDir: OUT_DIR, dichte: seitenMotiv.mobil ? 4 : 2, herkunft })}`);
          continue;
        }
        if (name === vorherMobil.name && !mobil) {
          await cdp.evaluate(`window.require("electron").webFrame.setZoomFactor(1); return true;`);
          mobil = true;
          cdp = await mobilEin(cdp, haenge, { dichte: 4, breite: TELEFON.width, hoehe: TELEFON.height });
          await dunkelBereit(cdp);
        }
        const motiv = name === vorher.name ? vorher : vorherMobil;
        console.log(`  ✓ ${await nimmMotiv(cdp, motiv, { outDir: OUT_DIR, dichte: motiv.mobil ? 4 : 2, herkunft })}`);
      } catch (e) {
        fehler++;
        console.log(`  ✗ ${name}: ${(e as Error).message}`);
      }
    }
  }, async () => {
    try {
      await browser.schliesse();
      if (mobil) { await mobilAus(cdp); cdp = await haenge(); }
      if (ablage) vaultZuruecklegen(vault, ablage);
      await cdp.evaluate(`
        document.getElementById("listing-ohne-rand")?.remove();
        for (const [k, v] of ${q(appVorher)}) app.vault.setConfig(k, v);
        app.updateTheme();
        ${PLUGIN}.settings.destination = ${q(zielVorher)};
        window.require("electron").webFrame.setZoomFactor(1);
        return true;
      `);
    } catch (e) {
      fehler++;
      console.log(`  ✗ Aufraeumen: ${(e as Error).message}`);
    }
    cdp.close();
  }, "Vault zuruecklegen");
  if (fehler > 0) throw new Error(`${fehler} Motiv(e) offen`);
  console.log("\nJetzt die Bilder ANSEHEN.");
}

main().then(() => exit(0), (e: Error) => { console.error(e.message); exit(1); });
