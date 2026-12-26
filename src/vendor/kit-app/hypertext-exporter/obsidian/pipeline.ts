// vendored from obsidian-kit@0.171.2, src/apps/hypertext-exporter/obsidian/pipeline.ts — do not hand-edit; re-vendor via tools/sync-kit.sh
// Der Ablauf (Bauplan Task 12, Spec 10.2): die feste Folge der Schritte, vom Sammeln der Menge bis zur fertigen Seite, dazu der Prüfbefehl und die Schnittstelle für die Kommandozeile.
// Hier wird nur verdrahtet; jeder Baustein steht in seiner Datei (Menge `core/set`, Zeichnen `obsidian/render`, Medien `obsidian/media`, Marken und Aufklappen `core/structure`,
// Übersichten `core/overview`, Seite `core/page`, Endprüfung `core/final-check`). Geschrieben wird nicht hier, sondern von `writeExport` (`output.ts`).
//
// Folge in `runExport` (die Nummern sind die der Spec 10.2); nach jedem Schritt und nach jeder Notiz ein Haltepunkt (`run.aborted` lesen, `await run.pause()`):
//   1+2  Menge sammeln, Bauanleitung lesen, Befunde sammeln   → ein Fehler hält hier an, vor dem Zeichnen
//   2b–5 je Notiz: Vorbehandeln, Zeichnen, Einfrieren, Schutz (`renderNote`), dann Medien (`embedMedia`)   → ein verdecktes Fenster hält an
//   6–9  Marken, Links, Aufklappen, Übersichten (`structure`)
//   11   Seite bauen (Stil, MathJax-Stile, Stempel), harte Endprüfung, zweiter Schutzdurchgang auf dem neu gelesenen Text   → ein Fehler hält an, es entsteht keine Seite
// Schritt 10 (Medien) läuft je Notiz gleich nach dem Zeichnen, weil die Adressen der Bilder nur dort gelten; Schritt 12 (Ausgeben) gehört `writeExport` und dem Aufrufer.
//
// Ein Abbruch oder ein Fehler gibt ein `ExportResult` mit `ok: false` und ohne `html`; der Aufrufer schreibt damit (`writeExport`) die Ergebnisdatei mit `ok:false`.
import { apiVersion, type App } from 'obsidian';
import { CODES } from '../core/finding-codes';
import { FindingList } from '../core/findings';
import { finalCheck, finalGuard } from '../core/final-check';
import { filterMathCss } from '../core/math-css';
import { buildOverview, summaryLine } from '../core/overview';
import { buildPage, buildToc, pageScript } from '../core/page';
import { DEFAULT_RECIPE, MB, notYetFindings, parseRecipe } from '../core/recipe';
import { resultJson } from '../core/result-file';
import { buildSet } from '../core/set';
import { stampMeta } from '../core/stamp';
import { structure } from '../core/structure';
import type { Column, CreateElPort, ExportResult, ExportScope, ExportSet, Finding, PackageFile, Recipe, RunControl, SetGroup, SetNode, SetNote } from '../core/types';
import { PAGE_BASE_STYLE } from '../core/base-css';
import { applyGrids, GRID_STYLE } from '../core/grid';
import { DEFAULT_THEME_KEY } from '../core/default-theme';
import { themedPageCss } from '../core/page-theme';
import { themeFindings } from '../core/theme-findings';
import { bytesToBase64 } from '../../../kit/data-url';
import { errorMessage } from '../../../kit/error-message';
import { formatBytes } from '../../../kit/format-bytes';
import { t } from '../../../kit/i18n';
import { createMacrotaskPause } from '../../../kit/macrotask-pause';
import { baseName, splitFileName } from '../../../kit/rel-path';
import { createRunSlot, type RunSlot } from '../../../kit/run-slot';
import { sha256HexUtf8 } from '../../../kit/sha256';
import { joinVaultPath, vaultDirname } from '../../../kit/vault-path';
import { enabledPluginIds, installedPlugins } from '../../../kit-obsidian/plugin-host';
import type { InlineMediaPorts } from '../../../kit-obsidian/inline-media';
import { readObsidianLanguage } from '../../../kit-obsidian/plugin-language';
import { readBytesOrPrev } from '../../../kit-obsidian/replace-file-safely';
import { resolveLinkTarget } from '../../../kit-obsidian/resolve-link';
import { collectInputs } from './collect';
import { RECIPE_KEY } from './insert-recipe';
import { PAGE_TEXTS } from '../core/page-texts';
import { createMediaPack, embedMedia, externalizeMedia, inlineGrowth, inlinePackMedia } from './media';
import { existingPage, outputPaths, outputTarget, writeCrashedRun, writeExport, type OutputHost } from './output';
import { assertWindowVisible, renderNote, type RenderDeps } from './render';
import type { HtSettings } from './settings';
import { readWebpageTheme } from './theme';
import { isRecord } from '../../../kit/is-record';
import { isInFolder } from '../../../kit/folder-scope';

export type ExportRequest = ExportScope;

/** Was der Ablauf vom Plugin braucht; `HypertextExporterPlugin` erfüllt es, ein Test gibt Fakes hinein. */
export interface PipelineHost extends OutputHost {
  app: App;
  settings: HtSettings;
  manifest: { version: string };
}

/** Nähte für Tests und für andere Umgebungen; alles ist optional, die Vorgabe ist Obsidian. */
export interface PipelineDeps {
  /** Zeichner, Dokument und Ports des Kits (`renderNote`); `inSet` setzt der Ablauf selbst. */
  render?: Omit<RenderDeps, 'inSet'>;
  /** Lade-Ports des Medien-Einbettens (`embedMedia`). */
  media?: InlineMediaPorts;
  /** Sichtbarkeit des Fensters; Vorgabe das aktive Fenster. */
  visibility?: Pick<Document, 'visibilityState'>;
  /** Inhalte der MathJax-`<style>`-Elemente; Vorgabe die des aktiven Dokuments. */
  mathStyles?: () => string[];
  /** Bytes einer MathJax-Schrift zu einer Adresse der App (ohne Schema); `null`, wenn es sie nicht gibt. Vorgabe `fetch` des aktiven Fensters. */
  loadFont?: (url: string) => Promise<Uint8Array | null>;
  obsidianVersion?: string;
  obsidianLang?: string;
  /** Basispfad des Vaults (Desktop) für die Endprüfung; `null` heißt: es gibt keinen. */
  basePath?: string | null;
}

/** Die Elemente der Seite entstehen über Obsidians Global `createEl` (Store-Regel `prefer-create-el`); der Kern kennt nur den Namen als Text, wie der Kit-Port von `anchor-walk`. */
const ELEMENTS: CreateElPort = { createEl: (tag) => createEl(tag as keyof HTMLElementTagNameMap), createDiv: () => createDiv() };
const OUTPUT_EXTENSION = '.html';
const FALLBACK_STEM = 'export';
/** Obergrenze der Ein-Datei-Form bei `auto`, auch wenn `output_limit_mb` höher steht: darüber sprengt die Zeichenkette die Grenze von V8 (rund 384 MB an Medien). */
const MAX_INLINE_BYTES = 256 * MB;

function stemOf(entryPath: string): string {
  const stem = splitFileName(baseName(entryPath)).stem;
  return stem === '' ? FALLBACK_STEM : stem;
}

/** Die Entscheidung von „Notiz exportieren“ und der Kommandozeile: trägt die Notiz einen Block `hypertext:`, ist die Menge ihr Ordner, sonst die Einzelnotiz. */
export function scopeForEntry(app: App, entryPath: string): ExportScope {
  const frontmatter = app.metadataCache.getCache(entryPath)?.frontmatter;
  const hasRecipe = frontmatter !== undefined && Object.prototype.hasOwnProperty.call(frontmatter, RECIPE_KEY);
  return hasRecipe ? { kind: 'folder', folder: vaultDirname(entryPath), entryPath } : { kind: 'note', entryPath };
}

/**
 * Die Menge, mit der eine Prüfung die Seite zur Notiz neu baut: wie `scopeForEntry`, aber ohne Bauanleitung gilt der Ordner, den die Ergebnisdatei des letzten Exports nennt
 * (Ordner-Export aus Ansicht oder CLI mit `folder=`). Ein Ordner, in dem die Notiz nicht liegt, zählt nicht; die Datei lenkt nur, was gelesen wird.
 */
export async function scopeForCheck(host: PipelineHost, entryPath: string): Promise<ExportScope> {
  const scope = scopeForEntry(host.app, entryPath);
  if (scope.kind === 'folder') return scope;
  const json = (await outputPaths(host, entryPath))?.json;
  const adapter = host.app.vault.adapter;
  if (json === undefined || json === null || !(await adapter.exists(json))) return scope;
  let stored: unknown;
  try {
    stored = JSON.parse(new TextDecoder().decode(await adapter.readBinary(json)));
  } catch {
    return scope;
  }
  const folder = isRecord(stored) ? stored['folder'] : undefined;
  if (typeof folder !== 'string' || !isInFolder(entryPath, folder, { root: true })) return scope;
  return { kind: 'folder', folder, entryPath };
}

/** Schritte 1 und 2: Menge sammeln, Bauanleitung der Einstiegsnotiz lesen. Die Einstiegsnotiz bestimmt bei „automatisch“ erst die Menge selbst. */
async function prepare(app: App, req: ExportRequest): Promise<{ scope: ExportScope; recipe: Recipe; set: ExportSet; findings: Finding[]; frontmatter: Record<string, unknown> }> {
  const first = await collectInputs(app, req, DEFAULT_RECIPE);
  let entryPath = req.entryPath;
  if (entryPath === '') entryPath = buildSet(req, first, DEFAULT_RECIPE).set.entry.path;
  const entry = entryPath === '' ? undefined : first.find((n) => n.path.normalize('NFC') === entryPath.normalize('NFC'));
  const parsed = parseRecipe(entry?.frontmatter[RECIPE_KEY]);
  const scope: ExportScope = { ...req, entryPath };
  // Quellen außerhalb des Ordners kennt erst die Bauanleitung.
  const inputs = parsed.recipe.sources.length > 0 ? await collectInputs(app, scope, parsed.recipe) : first;
  const built = buildSet(scope, inputs, parsed.recipe);
  return { scope, recipe: parsed.recipe, set: built.set, frontmatter: entry?.frontmatter ?? {}, findings: [...parsed.findings, ...notYetFindings(parsed.recipe), ...built.findings] };
}

function notesBelow(nodes: SetNode[]): SetNote[] {
  const out: SetNote[] = [];
  for (const node of nodes) {
    if ('children' in node) out.push(...notesBelow(node.children));
    else out.push(node);
  }
  return out;
}

/** Die Spalten der Zusatzzeile je Notiz: die der nächsten Gruppe darüber, die welche hat (Untergruppen aus Ordnern tragen keine eigene Angabe). */
function summaryColumns(nodes: SetNode[], inherited: Column[], into: Map<string, Column[]>): void {
  for (const node of nodes) {
    if ('children' in node) summaryColumns(node.children, node.summaryLine.length > 0 ? node.summaryLine : inherited, into);
    else if (inherited.length > 0) into.set(node.path, inherited);
  }
}

/** Übersichten und Zusatzzeilen (Schritt 9), eingehängt in `structure`. Befunde (`field.missing`) sammelt der Rückgabewert. */
function makeExtras(set: ExportSet, recipe: Recipe, ports: CreateElPort): { extras: Parameters<typeof structure>[4]; findings: () => Finding[] } {
  const columns = new Map<string, Column[]>();
  summaryColumns(set.nodes, [], columns);
  const overviewFindings: Finding[] = [];
  const summarized = new Set<string>();
  const missingIn = new Map<string, Set<string>>();
  const extras: Parameters<typeof structure>[4] = {
    createEl: (tag) => ports.createEl(tag),
    createDiv: () => ports.createDiv(),
    summaryOf(note) {
      const cols = columns.get(note.path);
      if (cols === undefined) return null;
      const line = summaryLine(note, cols);
      summarized.add(note.path);
      for (const name of line.missing) {
        const paths = missingIn.get(name) ?? new Set<string>();
        paths.add(note.path);
        missingIn.set(name, paths);
      }
      return line.text === '' ? null : line.text;
    },
    overviewFor(group: SetGroup, anchors) {
      if (group.overview.length === 0) return null;
      const built = buildOverview(notesBelow(group.children), group.overview, anchors, ports, recipe.lang);
      overviewFindings.push(...built.findings);
      return built.table;
    },
  };
  const findings = (): Finding[] => {
    const out = [...overviewFindings];
    for (const [name, paths] of missingIn) {
      // Ein Feld, das eine Übersicht schon gemeldet hat, wird nicht noch einmal gemeldet.
      if (overviewFindings.some((f) => f.code === CODES.fieldMissing && f.args?.[0] === name)) continue;
      out.push({ severity: 'warning', code: CODES.fieldMissing, variant: 'summary-line', args: [name, paths.size, summarized.size] });
    }
    return out;
  };
  return { extras, findings };
}

/**
 * Die Regeln der MathJax-Stile des Fensters, je Regel `cssText`. MathJax hängt Regeln für neue Zeichen und Bauteile per `insertRule` an; der Textinhalt des
 * `<style>`-Elements wächst dabei nicht mit (gemessen 2026-11-24: 11688 Zeichen Text, 164 bis 207 Regeln im Blatt), das CSSOM trägt alles.
 * Ein Element ohne lesbares Blatt fällt auf seinen Textinhalt zurück.
 */
export function windowMathStyles(): string[] {
  return Array.from(activeDocument.querySelectorAll('style#MJX-CHTML-styles')).map((el) => {
    const sheet = (el as HTMLStyleElement).sheet;
    if (sheet === null || sheet === undefined) return el.textContent ?? '';
    return Array.from(sheet.cssRules, (rule) => rule.cssText).join('\n');
  });
}

async function fetchFont(url: string): Promise<Uint8Array | null> {
  const res = await activeWindow.fetch(url);
  return res.ok ? new Uint8Array(await res.arrayBuffer()) : null;
}

/**
 * Lädt die Schriften, die MathJax aus der App selbst nimmt, als `data:`. Nur Adressen ohne Schema, ohne `//`, ohne Rückstrich und ohne Steuer- oder Leerzeichen (der URL-Leser streicht Tab und Umbruch und liest `\\` wie `/`): ein fremdes Ziel wird nie angefragt.
 * Was nicht kommt oder keine WOFF-Datei ist, fehlt in der Tabelle; sein Befund `math.font-url` bleibt stehen.
 */
async function embeddableFonts(urls: readonly string[], load: (url: string) => Promise<Uint8Array | null>): Promise<Map<string, string>> {
  const fonts = new Map<string, string>();
  for (const url of urls) {
    // Zuerst: alles unterhalb von „!“ (Steuerzeichen und Leerzeichen) und der Rückstrich; als Verneinung geschrieben, ohne Steuerzeichen im Muster.
    if (/[^!-\u{10FFFF}]|\\/u.test(url) || /^(?:[a-z][a-z0-9+.-]*:|\/\/)/i.test(url)) continue;
    let bytes: Uint8Array | null = null;
    try { bytes = await load(url); } catch { /* der Befund nennt die Adresse */ }
    if (bytes === null) continue;
    const magic = String.fromCharCode(...bytes.subarray(0, 4));
    if (magic === 'wOF2') fonts.set(url, `data:font/woff2;base64,${bytesToBase64(bytes)}`);
    else if (magic === 'wOFF') fonts.set(url, `data:font/woff;base64,${bytesToBase64(bytes)}`);
  }
  return fonts;
}

/** Benutzte MathJax-Zeichen und -Elemente im gezeichneten Baum und die Stile des Fensters, gefiltert (Spec 4b), mit eingebetteten Schriften; ohne Formel nichts. */
async function mathCss(roots: Iterable<HTMLElement>, deps: PipelineDeps): Promise<{ css: string; findings: Finding[]; embeddedFonts: boolean }> {
  const used = new Set<string>();
  const elements = new Set<string>();
  const classes = new Set<string>();
  let formulas = false;
  for (const root of roots) {
    if (root.querySelector('mjx-container') !== null) formulas = true;
    for (const el of Array.from(root.querySelectorAll('*'))) {
      const name = el.tagName.toLowerCase();
      if (name.startsWith('mjx-')) elements.add(name);
      for (const cls of Array.from(el.classList)) classes.add(cls);
    }
    for (const el of Array.from(root.querySelectorAll('mjx-c'))) {
      for (const cls of Array.from(el.classList)) {
        const m = /^mjx-c([0-9A-Fa-f]+)$/.exec(cls);
        if (m !== null) used.add(m[1] ?? '');
      }
    }
  }
  if (!formulas) return { css: '', findings: [], embeddedFonts: false };
  const styles = deps.mathStyles !== undefined ? deps.mathStyles() : windowMathStyles();
  const bare = filterMathCss(styles, used, elements, { classes });
  const fonts = await embeddableFonts(bare.missingFonts, deps.loadFont ?? fetchFont);
  if (fonts.size === 0) return { css: bare.css, findings: bare.findings, embeddedFonts: false };
  const full = filterMathCss(styles, used, elements, { classes, fonts });
  return { css: full.css, findings: full.findings, embeddedFonts: true };
}

function readBasePath(app: App): string | null {
  const adapter = app.vault.adapter as unknown as { getBasePath?: () => string };
  return typeof adapter.getBasePath === 'function' ? adapter.getBasePath() : null;
}

/** Die aktivierten Community-Plugins für den vollen Stempel (Kit `plugin-host`, nur lesend). */
function enabledPlugins(app: App): Array<{ id: string; version: string }> {
  const versions = new Map(installedPlugins(app).map((p) => [p.id, p.version]));
  return enabledPluginIds(app).map((id) => ({ id, version: versions.get(id) ?? '' }));
}

/**
 * Die ganze Folge bis zur fertigen Seite. Wirft bei einem unerwarteten Fehler (der Aufrufer fängt ihn: `ExportActions` und `exportApi` tun es);
 * Fehler im Sinne der Seite (Bauanleitung, Endprüfung, verdecktes Fenster) und Abbruch kommen als `ok: false` ohne `html`.
 */
export async function runExport(host: PipelineHost, req: ExportRequest, run: RunControl, deps: PipelineDeps = {}): Promise<ExportResult> {
  const { app } = host;
  const findings = new FindingList();
  let entryPath = req.entryPath;
  const stats: ExportResult['stats'] = { notes: 0, bytes: 0, mediaBytes: {} };
  let themeLabel: string | undefined;
  const result = (ok: boolean, html?: string, media?: PackageFile[]): ExportResult => ({
    ok,
    ...(media !== undefined ? { package: { media } } : {}),
    ...(themeLabel !== undefined ? { theme: themeLabel } : {}),
    ...(html !== undefined ? { html } : {}),
    fileName: `${stemOf(entryPath)}${OUTPUT_EXTENSION}`,
    ...(entryPath !== '' ? { entryPath } : {}),
    ...(req.kind === 'folder' ? { folder: req.folder } : {}),
    findings: findings.sorted(),
    stats: { notes: stats.notes, bytes: stats.bytes, mediaBytes: { ...stats.mediaBytes } },
  });
  /** Haltepunkt: gibt die Oberfläche frei und sagt, ob abgebrochen wurde. */
  const stop = async (): Promise<boolean> => {
    await run.pause();
    return run.aborted;
  };

  // 1 und 2: Menge, Bauanleitung, Befunde
  const prepared = await prepare(app, req);
  entryPath = prepared.set.entry.path !== '' ? prepared.set.entry.path : req.entryPath;
  const { recipe, set } = prepared;
  findings.addAll(prepared.findings);
  stats.notes = set.notesInOrder.length;
  if (await stop()) return result(false);
  if (findings.hasError()) return result(false);
  const hidden = assertWindowVisible(deps.visibility);
  if (hidden !== null) { findings.add(hidden); return result(false); }

  // 2b bis 5 und 10: jede Notiz zeichnen, dann ihre Medien einsetzen
  const inSet = new Set(set.notesInOrder.map((n) => n.path));
  const roots = new Map<string, HTMLElement>();
  let grids = 0;
  const pack = recipe.output === 'file' ? undefined : createMediaPack();
  const total = set.notesInOrder.length;
  for (const [index, note] of set.notesInOrder.entries()) {
    run.progress(index, total, note.title);
    if (await stop()) return result(false);
    const rendered = await renderNote(app, note, recipe, run, { ...deps.render, inSet: (path) => inSet.has(path) });
    findings.addAll(rendered.findings);
    // Ein verdecktes Fenster gilt für alle weiteren Notizen ebenso: weiterzeichnen hieße nur warten.
    if (rendered.findings.some((f) => f.code === CODES.renderHiddenWindow)) return result(false);
    const media = await embedMedia(app, rendered.root, note, recipe, deps.media, pack);
    findings.addAll(media.findings);
    for (const [mime, bytes] of Object.entries(media.mediaBytes)) stats.mediaBytes[mime] = (stats.mediaBytes[mime] ?? 0) + bytes;
    // Zustandsraster (Spec 10.12) je Notiz, vor den Übersichten: deren Tabellen sind keine Notiz-Tabellen.
    if (recipe.grids !== null) grids += applyGrids(rendered.root, recipe.grids, recipe.lang);
    roots.set(note.path, rendered.root);
    if (await stop()) return result(false);
  }
  run.progress(total, total, '');
  const math = await mathCss(roots.values(), deps);
  findings.addAll(math.findings);

  // 6 bis 9: Marken, Links, Aufklappen, Übersichten
  const { extras, findings: extraFindings } = makeExtras(set, recipe, ELEMENTS);
  // Wie Zeichner (`render`) und Erwähnungen (`collect`): eine Auflösung im Kit, damit dieselbe Schreibweise überall dieselbe Datei trifft.
  const resolve = (link: string, from: string): string | null => {
    const found = resolveLinkTarget(app, link, from);
    return found.ok ? found.file.path : null;
  };
  const structured = structure(set, roots, recipe, resolve, extras, prepared.scope.kind === 'folder' ? prepared.scope.folder : undefined);
  findings.addAll(structured.findings);
  findings.addAll(extraFindings());
  if (await stop()) return result(false);
  if (findings.hasError()) return result(false);

  // 11: Seite bauen. Das Thema liefert nur ausgewertete Werte, nie rohes CSS; was es nicht liefern konnte, steht als Befund, der Export läuft weiter.
  const theme = await readWebpageTheme(app, host.settings, prepared.frontmatter, recipe.theme);
  findings.addAll(themeFindings(theme.problems));
  if (theme.internal) findings.add({ severity: 'info', code: CODES.themeInternal, args: [theme.label] });
  if (theme.key !== DEFAULT_THEME_KEY) themeLabel = theme.label;
  const themeCss = themedPageCss(theme.values, theme.custom);
  const stamp = stampMeta({
    pluginVersion: host.manifest.version,
    obsidianVersion: deps.obsidianVersion ?? apiVersion,
    obsidianLang: deps.obsidianLang ?? readObsidianLanguage() ?? 'en',
    themeKey: theme.key,
    themeSha256: sha256HexUtf8(themeCss),
    ...(theme.internal ? { themeSharing: 'internal' as const } : {}),
    blocks: recipe.blocks,
    embeds: recipe.embeds,
    remoteImages: recipe.remoteImages,
    ...(recipe.stamp === 'full' ? { plugins: enabledPlugins(app) } : {}),
  });
  const toc = buildToc(set, structured.anchors, structured.groupAnchors);
  const css = `${PAGE_BASE_STYLE}\n${themeCss}${grids > 0 ? `\n${GRID_STYLE}` : ''}`;
  const page = (body: HTMLElement, relativeMedia: boolean): string =>
    buildPage({ title: set.title, lang: recipe.lang, toc, body, css, mathCss: math.css, embeddedFonts: math.embeddedFonts, relativeMedia, ports: ELEMENTS, stamp });
  const sizeOf = (text: string): number => new TextEncoder().encode(text).length;
  // 12 (Form): `file` ist eine Datei; `package` legt die Medien als eigene Dateien neben die Seite, `auto` über der Grenze auch. Entschieden wird nach den Bytes, bevor eine `data:`-Zeichenkette entsteht.
  const body = structured.body;
  let html = '';
  let media: PackageFile[] | undefined;
  let asPackage = recipe.output === 'package';
  if (pack !== undefined && !asPackage) asPackage = sizeOf(page(body, false)) + inlineGrowth(body, pack) > Math.min(recipe.outputLimitMb * MB, MAX_INLINE_BYTES);
  if (asPackage && pack !== undefined) {
    const copy = body.cloneNode(true) as HTMLElement;
    media = externalizeMedia(copy, pack);
    html = page(copy, true);
  } else {
    const left = pack === undefined ? [] : inlinePackMedia(body, pack, PAGE_TEXTS[recipe.lang].media.later);
    for (const name of left) findings.add({ severity: 'info', code: CODES.mediaLater, args: [name] });
    html = page(body, false);
  }
  if (await stop()) return result(false);

  // Harte Endprüfung am fertigen Text
  const parsed = new DOMParser().parseFromString(html, 'text/html').documentElement;
  findings.addAll(finalCheck(html, parsed, deps.basePath !== undefined ? deps.basePath : readBasePath(app)));
  // Zweiter Schutzdurchgang auf dem neu gelesenen Text (verändert `parsed`, deshalb nach der Endprüfung)
  findings.addAll(finalGuard(parsed, pageScript(recipe.lang)));
  if (findings.hasError()) return result(false);

  // Die Größe steht als Hinweis, über der Grenze (nur bei `file`) zusätzlich als Warnung.
  stats.bytes = sizeOf(html);
  findings.add({ severity: 'info', code: CODES.outputSize, args: [stats.bytes, formatBytes(stats.bytes)] });
  if (media !== undefined) {
    const total = stats.bytes + media.reduce((sum, f) => sum + f.data.length, 0);
    findings.add({ severity: 'info', code: CODES.outputPackage, args: [media.length, formatBytes(total)] });
  } else if (stats.bytes > recipe.outputLimitMb * MB) {
    findings.add({ severity: 'warning', code: CODES.outputOverLimit, args: [recipe.outputLimitMb] });
  }
  return result(true, html, media);
}

export type CheckStatus = 'same' | 'differs' | 'no-export' | 'nothing-to-compare' | 'failed' | 'cancelled';

/** Ergebnis des Prüfbefehls. `path` ist der Pfad der verglichenen Datei (leer, wo es keine gibt); `firstDiff` der erste abweichende Byte-Index (ab 0); `findings` die der neuen Fassung. */
export interface CheckResult {
  status: CheckStatus;
  same: boolean;
  firstDiff?: number;
  path: string;
  findings: Finding[];
}

/** Erster Byte-Index, an dem beide verschieden sind; bei einem Präfix die Länge des kürzeren; `-1`, wenn sie gleich sind. */
function firstDifference(a: Uint8Array, b: Uint8Array): number {
  const common = Math.min(a.length, b.length);
  for (let i = 0; i < common; i++) if (a[i] !== b[i]) return i;
  return a.length === b.length ? -1 : common;
}

/**
 * Baut die Seite noch einmal (derselbe Ablauf wie der Export, ohne zu schreiben) und vergleicht sie Byte für Byte mit der vorhandenen Datei.
 * Beim Ziel „Teilen“ bleibt die Seite nur bis zum nächsten Export gespeichert: dort gibt es nichts zu vergleichen (`nothing-to-compare`). Ohne Ausgabe (`no-export`) wird gar nicht gezeichnet.
 * Ein Vergleich braucht die Einstiegsnotiz (`req.entryPath`), weil sie den Ort der Ausgabe bestimmt; ohne sie gilt `no-export`.
 */
export async function checkExport(host: PipelineHost, req: ExportRequest, run: RunControl, deps: PipelineDeps = {}): Promise<CheckResult> {
  if (outputTarget(host).destination === 'share') return { status: 'nothing-to-compare', same: false, path: '', findings: [] };
  const paths = req.entryPath === '' ? null : await outputPaths(host, req.entryPath);
  const adapter = host.app.vault.adapter;
  const stored = paths === null ? null : await existingPage(adapter, paths);
  if (paths === null || stored === null) return { status: 'no-export', same: false, path: paths?.html ?? '', findings: [] };
  const fresh = await runExport(host, req, run, deps);
  if (run.aborted) return { status: 'cancelled', same: false, path: stored, findings: fresh.findings };
  if (!fresh.ok || fresh.html === undefined) return { status: 'failed', same: false, path: stored, findings: fresh.findings };
  // Verglichen wird die Seite der Form, die der neue Lauf wählt; die Mediendateien eines Pakets ebenso.
  const page = fresh.package === undefined ? paths.html : paths.packagePage;
  const expected: Array<[string, Uint8Array]> = [
    [page, new TextEncoder().encode(fresh.html)],
    ...(fresh.package?.media ?? []).map((m): [string, Uint8Array] => [joinVaultPath(vaultDirname(page), m.path), m.data]),
  ];
  for (const [path, bytes] of expected) {
    // Nach einem Abbruch beim Ersetzen liegt die Fassung als `.prev` da.
    const have = await readBytesOrPrev(adapter, path);
    if (have === null) return { status: 'differs', same: false, firstDiff: 0, path, findings: fresh.findings };
    const at = firstDifference(bytes, new Uint8Array(have));
    if (at >= 0) return { status: 'differs', same: false, firstDiff: at, path, findings: fresh.findings };
  }
  return { status: 'same', same: true, path: page, findings: fresh.findings };
}

/** Öffentliche Schnittstelle (`plugin.api`) für Kommandozeile und andere Plugins. */
export interface ExportApi {
  /**
   * Exportiert die Notiz (ihr Ordner, wenn sie eine Bauanleitung trägt, sonst sie allein), schreibt Seite und Ergebnisdatei nach dem Ziel der Einstellungen und liefert
   * erst nach dem Schreiben genau den Text der Ergebnisdatei (`resultJson`). Wirft nie: jeder Fehler steht als Befund im Text. Der Exit-Code von `obsidian eval` ist immer 0.
   * Läuft schon ein Export (Ansicht, Befehl, Dateimenü, CLI oder diese Schnittstelle), kommt `ok:false` mit dem Befund `export.busy` und es wird nichts geschrieben,
   * auch keine Ergebnisdatei. Endet der Lauf mit einer Ausnahme, wird die Ergebnisdatei mit `ok:false` ersetzt, damit keine alte `ok:true` liegen bleibt.
   */
  exportAndWait(entryPath: string): Promise<string>;
}

/** `exporting` ist die eine Export-Sperre der App (`ActionsHost.exporting`, `CliHost.exporting`); ohne sie sperrt die Schnittstelle nur gegen sich selbst. */
export function exportApi(host: PipelineHost & { exporting?: RunSlot }, deps: PipelineDeps = {}): ExportApi {
  const exporting = host.exporting ?? createRunSlot();
  const drawAndWrite = async (entryPath: string): Promise<string> => {
    const pause = createMacrotaskPause();
    const run: RunControl = { aborted: false, pause: () => pause.pause(), progress: () => {} };
    let result: ExportResult = { ok: false, fileName: `${stemOf(entryPath)}${OUTPUT_EXTENSION}`, findings: [], stats: { notes: 0, bytes: 0, mediaBytes: {} } };
    try {
      result = await runExport(host, scopeForEntry(host.app, entryPath), run, deps);
      return await writeExport(host, result, result.entryPath ?? entryPath);
    } catch (e) {
      // `writeExport` wirft nie, hier ist also der Lauf selbst gescheitert: wie Ansicht und CLI die Ergebnisdatei mit ok:false ersetzen.
      if (entryPath !== '') return await writeCrashedRun(host, entryPath, errorMessage(e));
      return resultJson({ ...result, findings: [{ severity: 'error', code: CODES.exportFailed, args: [errorMessage(e)] }] }, null, t);
    } finally {
      pause.close();
    }
  };
  return {
    async exportAndWait(entryPath) {
      const slot = exporting.begin();
      if (slot === null) {
        const busy: ExportResult = { ok: false, fileName: `${stemOf(entryPath)}${OUTPUT_EXTENSION}`, entryPath, findings: [{ severity: 'error', code: CODES.exportBusy, args: [] }], stats: { notes: 0, bytes: 0, mediaBytes: {} } };
        return resultJson(busy, null, t);
      }
      try {
        return await drawAndWrite(entryPath);
      } finally {
        slot.finish();
      }
    },
  };
}
