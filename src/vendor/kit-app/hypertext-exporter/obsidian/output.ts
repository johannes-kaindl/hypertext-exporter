// vendored from obsidian-kit@0.171.2, src/apps/hypertext-exporter/obsidian/output.ts — do not hand-edit; re-vendor via tools/sync-kit.sh
// Ausgabe schreiben (Bauplan Task 12, Etappe 0 Zusatzmessung 6): die Seite und die Ergebnisdatei `<basis>.export.json` neben ihr.
// Ziel und Ersetzen trägt das Kit (`writeExportOutput`, Bestellung 13): Zwischendatei `<ziel>.tmp`, Zurücklesen, alte Fassung als `.prev` beiseite, `.tmp` wird das Ziel.
// Ein Abbruch lässt nie eine halbe Datei zurück; eine liegengebliebene `.tmp` oder `.prev` überschreibt oder räumt der nächste Lauf. Beide Endungen sind keine Markdown-Dateien
// und gehören damit nie zur Menge des nächsten Laufs (Byte-Gleichheit, Spec 10.8).
// `runExport`, `checkExport` und `exportApi` kommen mit der Menge (Task 5) und der Seite (Task 10); hier steht nur das Schreiben.
import type { App } from 'obsidian';
import { CODES } from '../core/finding-codes';
import { exportOk, resultJson } from '../core/result-file';
import type { ExportResult, Finding, PackageFile } from '../core/types';
import { errorMessage } from '../../../kit/error-message';
import { getLang, t } from '../../../kit/i18n';
import { outputFileName, resolveOutputPath } from '../../../kit/output-target';
import { baseName, splitFileName } from '../../../kit/rel-path';
import { joinVaultPath, vaultDirname } from '../../../kit/vault-path';
import { peekAttachmentPath } from '../../../kit-obsidian/attachment-path';
import { writeExportOutput, type ExportOutputOptions } from '../../../kit-obsidian/export-output';
import { readOutputTarget, type OutputTarget } from '../../../kit-obsidian/output-destination-setting';
import { readBytesOrPrev, replaceFileSafely, REPLACE_PREV_SUFFIX, REPLACE_TMP_SUFFIX } from '../../../kit-obsidian/replace-file-safely';
import { shareExportStrings } from '../../../kit-obsidian/share-export';
import { sha256Hex } from '../../../kit/sha256';
import { createZip } from '../../../kit/zip';
import { bytesEqual } from '../../../kit/bytes-equal';
import { isRecord } from '../../../kit/is-record';
import type { HtSettings } from './settings';

/** Was das Schreiben vom Plugin braucht; `HypertextExporterPlugin` erfüllt es, ein Test gibt eine Fake-Platte hinein. */
export interface OutputHost {
  app: App;
  settings: Pick<HtSettings, 'destination' | 'destinationFolder'>;
}

const HTML_EXTENSION = '.html';
const RESULT_SUFFIX = '.export.json';
/** Versteckter Ordner im Vault für das Ziel „Teilen“ (Name des Plugins, damit das Leeren nur eigene Reste trifft). */
const SHARE_DIR = '.hypertext-export';
/** Beide Formen landen in diesem Ordner: Nach dem Wechsel zwischen Seite und Paket ist die vorige Datei weiter die eigene. */
const shareTarget = (): NonNullable<ExportOutputOptions['share']> => ({ dir: SHARE_DIR, strings: shareExportStrings(getLang()), ownExtensions: [HTML_EXTENSION, '.zip'] });
const MIME_HTML = 'text/html';
const FALLBACK_NAME = 'export';
/** Paket-Form (Spec 10.11): Ordner neben dem Ort der Datei-Form, mit `index.html`, `media/` und dem Verzeichnis der selbst geschriebenen Dateien. */
const PACKAGE_SUFFIX = '-package';
const PACKAGE_PAGE = 'index.html';
const PACKAGE_MANIFEST = 'hypertext-package.json';
const PACKAGE_GENERATOR = 'hypertext-exporter';
const MEDIA_PATH = /^media\/[0-9a-f]+\.[a-z0-9]+$/;
const MIME_ZIP = 'application/zip';

/** Das geltende Ausgabeziel: der gemeinsame Wert des Settings Assistant vor dem eigenen (Kit `readOutputTarget`); das gespeicherte Ziel darf noch einen alten Namen tragen (`beside-entry`, `folder`). Nur hierüber lesen, nie `settings.destination`. */
export function outputTarget(plugin: OutputHost): OutputTarget {
  return readOutputTarget(plugin.app, { destination: plugin.settings.destination, folder: plugin.settings.destinationFolder }, 'besideNote');
}

function writeFailure(reason?: string): Finding {
  return reason === undefined
    ? { severity: 'error', code: CODES.outputWriteFailed, variant: 'no-path', args: [] }
    : { severity: 'error', code: CODES.outputWriteFailed, args: [reason] };
}

function failed(result: ExportResult, ...extra: Finding[]): ExportResult {
  const { html: _dropped, package: _files, ...rest } = result;
  return { ...rest, ok: false, findings: [...result.findings, ...extra] };
}

/**
 * Schreibt die Seite nach dem Ziel der Einstellungen und liefert den Text der Ergebnisdatei (`resultJson`) zurück; wirft nie.
 * - `beside-entry` und `folder`: `<basis>.html` und `<basis>.export.json` im selben Ordner, beide abbruchsicher ersetzt; `basis` ist der Name der Einstiegsnotiz.
 * - `share`: die Seite geht an das Teilen-Blatt des Kits, es gibt keine Ergebnisdatei und keinen Vault-Pfad (`path` ist `null`).
 * - `ok: false` (oder ein Fehlerbefund): keine HTML-Datei, eine vorhandene bleibt unberührt; die Ergebnisdatei wird mit `ok:false` und `path:null` ersetzt,
 *   damit nie eine alte `ok:true` neben dem gescheiterten Lauf liegt.
 * - Scheitert das Schreiben der Seite, wird daraus `ok:false` mit dem Befund `output.write-failed`.
 */
export async function writeExport(plugin: OutputHost, result: ExportResult, entryPath: string): Promise<string> {
  try {
    return await write(plugin, result, entryPath);
  } catch (e) {
    return resultJson(failed(result, writeFailure(errorMessage(e))), null, t);
  }
}

/**
 * Nach einem Lauf, der mit einer Ausnahme endete: schreibt die Ergebnisdatei mit `ok:false` und dem Befund `export.failed`, damit keine alte `ok:true` liegen bleibt.
 * Liefert den Text der Ergebnisdatei; wirft nie.
 */
export async function writeCrashedRun(plugin: OutputHost, entryPath: string, failure: string): Promise<string> {
  const finding: Finding = { severity: 'error', code: CODES.exportFailed, args: [failure] };
  return writeExport(plugin, { ok: false, fileName: baseName(entryPath), findings: [finding], stats: { notes: 0, bytes: 0, mediaBytes: {} } }, entryPath);
}

/** Die Angaben, die das Kit für Ziel und Dateinamen braucht; derselbe Satz für das Schreiben und für `outputPaths`, damit beide Namen nie auseinanderlaufen. */
function pathInput(plugin: OutputHost, entryPath: string, target: OutputTarget) {
  return {
    baseName: splitFileName(baseName(entryPath)).stem,
    extension: HTML_EXTENSION,
    noteDir: vaultDirname(entryPath),
    customFolder: target.folder,
    attachmentPath: '',
    fallbackName: FALLBACK_NAME,
  };
}

/**
 * Der Pfad der Seite im Anhang-Ordner: der Ordner, den Obsidian für einen Anhang der Einstiegsnotiz wählt, und der Name der Seite. Obsidian gibt bei einem belegten Namen einen
 * nummerierten (`bericht 1.html`); dieses Plugin ersetzt aber seine Seite (Byte-Gleichheit, `check`), deshalb zählt nur der Ordner aus der Antwort, nicht ihr Name.
 * `peek`: ohne Obsidian den Ordner anlegen zu lassen (Vorschau, Prüfung, Trockenlauf), `null`, wenn sich der Pfad so nicht sagen lässt; `ask`: beim Schreiben, Obsidian legt den Ordner an.
 */
async function attachmentPagePath(plugin: OutputHost, entryPath: string, how: 'peek' | 'ask', common: ReturnType<typeof pathInput>): Promise<string | null> {
  const name = outputFileName(common.baseName, common.extension, common.fallbackName);
  const resolved = how === 'peek'
    ? await peekAttachmentPath(plugin.app, name, entryPath)
    : await plugin.app.fileManager.getAvailablePathForAttachment(name, entryPath);
  return resolved === null ? null : joinVaultPath(vaultDirname(resolved), name);
}

/** Die Pfade zur Einstiegsnotiz: `html` und `json` (beim Ziel „Teilen“ `json: null` und `html` im versteckten Export-Ordner); `null`, wenn sich kein Pfad ergibt. */
export interface OutputPaths {
  html: string;
  /** Die Seite der Paket-Form (`<basis>-package/index.html`). */
  packagePage: string;
  json: string | null;
}

const packagePageOf = (html: string): string => joinVaultPath(vaultDirname(html), `${splitFileName(baseName(html)).stem}${PACKAGE_SUFFIX}/${PACKAGE_PAGE}`);

/** Die Datei selbst, oder `null`, wenn nur ihre beiseitegelegte Fassung (`.prev`, Abbruch beim Ersetzen) da ist oder gar nichts: dann der Pfad der `.prev`. */
async function fileOrPrev(adapter: App['vault']['adapter'], path: string): Promise<string | null> {
  if (await adapter.exists(path)) return path;
  const prev = `${path}${REPLACE_PREV_SUFFIX}`;
  return (await adapter.exists(prev)) ? prev : null;
}

/**
 * Die vorhandene Seite, Datei- oder Paket-Form (auch nur als `.prev`): zuerst die, die die Ergebnisdatei nennt, sonst die zuletzt geschriebene; `null`, wenn keine da ist.
 * Die Zeit des Pakets ist die neuere von Seite und Verzeichnis: eine unveränderte Seite wird nicht neu geschrieben, das Verzeichnis jedes Mal.
 */
export async function existingPage(adapter: App['vault']['adapter'], paths: OutputPaths): Promise<string | null> {
  const file = await fileOrPrev(adapter, paths.html);
  const pack = await fileOrPrev(adapter, paths.packagePage);
  if (paths.json !== null) {
    try {
      const bytes = await readBytesOrPrev(adapter, paths.json);
      const stored: unknown = bytes === null ? null : JSON.parse(new TextDecoder().decode(bytes));
      const path = isRecord(stored) ? stored['path'] : undefined;
      // Nur einer der beiden eigenen Pfade zählt: die Datei lenkt nicht, was geöffnet wird.
      if (path === paths.html && file !== null) return file;
      if (path === paths.packagePage && pack !== null) return pack;
    } catch { /* unlesbare Ergebnisdatei: nach dem, was da ist */ }
  }
  if (file === null || pack === null) return file ?? pack;
  const time = async (path: string): Promise<number> => (await adapter.stat(path))?.mtime ?? 0;
  const packTime = Math.max(await time(pack), await time(joinVaultPath(vaultDirname(paths.packagePage), PACKAGE_MANIFEST)));
  return packTime > (await time(file)) ? pack : file;
}

async function planPaths(plugin: OutputHost, entryPath: string, how: 'peek' | 'ask'): Promise<OutputPaths | null> {
  const target = outputTarget(plugin);
  const common = pathInput(plugin, entryPath, target);
  if (target.destination === 'share') {
    const html = `${SHARE_DIR}/${outputFileName(common.baseName, common.extension, common.fallbackName)}`;
    return { html, packagePage: packagePageOf(html), json: null };
  }
  const attachmentPath = target.destination === 'attachmentFolder' ? await attachmentPagePath(plugin, entryPath, how, common) : '';
  if (attachmentPath === null) return null;
  const html = resolveOutputPath(target.destination, { ...common, attachmentPath });
  if (html === null) return null;
  return { html, packagePage: packagePageOf(html), json: joinVaultPath(vaultDirname(html), `${splitFileName(baseName(html)).stem}${RESULT_SUFFIX}`) };
}

/**
 * Wo die Ausgabe zur Einstiegsnotiz liegt: `html` (die Seite) und `json` (die Ergebnisdatei, `null` beim Ziel „Teilen“, dort gibt es keine).
 * Beim Ziel „Teilen“ ist `html` die Datei im versteckten Export-Ordner des Vaults (sie bleibt bis zum nächsten Export liegen). `null`, wenn sich kein Pfad ergibt;
 * beim Anhang-Ordner auch dann, wenn er sich nur sagen ließe, indem Obsidian den fehlenden Ordner anlegt (Vorschau und Prüfung legen nichts an). `how: 'ask'` ist für einen Lauf, der danach schreibt.
 */
export async function outputPaths(plugin: OutputHost, entryPath: string, how: 'peek' | 'ask' = 'peek'): Promise<OutputPaths | null> {
  return planPaths(plugin, entryPath, how);
}

interface PackageManifest { files: Record<string, string[]>; /** Dateien, die ein Lauf gerade schreibt; bleibt nach einem Abbruch stehen. */ pending: string[] }

/** Der Anfang jedes Verzeichnisses (`manifestBytes`); eine halbe `.tmp` davon ist als eigene zu erkennen. */
const MANIFEST_HEAD = `{\n  "generator": "${PACKAGE_GENERATOR}"`;

/** `null`, wenn der Text kein Verzeichnis dieses Plugins ist. */
function readManifest(text: string): PackageManifest | null {
  try {
    const raw: unknown = JSON.parse(text);
    if (!isRecord(raw) || raw['generator'] !== PACKAGE_GENERATOR || !isRecord(raw['files'])) return null;
    const strings = (v: unknown): string[] => (Array.isArray(v) ? v.filter((h): h is string => typeof h === 'string') : []);
    const files: Record<string, string[]> = {};
    for (const [name, hashes] of Object.entries(raw['files'])) files[name] = strings(hashes);
    return { files, pending: strings(raw['pending']) };
  } catch {
    return null;
  }
}

function manifestBytes(files: Record<string, string[]>, pending: readonly string[]): Uint8Array {
  const sorted = Object.fromEntries(Object.keys(files).sort().map((name) => [name, files[name] ?? []]));
  const open = pending.length === 0 ? {} : { pending: [...pending].sort() };
  return new TextEncoder().encode(`${JSON.stringify({ generator: PACKAGE_GENERATOR, version: 1, files: sorted, ...open }, null, 2)}\n`);
}

type PackageWrite = { ok: true } | { ok: false; finding: Finding };

interface PackagePlan { dir: string; manifestPath: string; known: PackageManifest; targets: Array<[string, Uint8Array]>; same: Set<string> }

const foreignFinding = (path: string): Finding => ({ severity: 'error', code: CODES.outputPackageForeign, args: [path] });

/**
 * Die Prüfung vor dem ersten Schreiben. Ein vorhandener Ordner muss leer sein (eine eigene halbe `.tmp` des Verzeichnisses zählt nicht) oder das Verzeichnis dieses Plugins tragen
 * (auch nur als `.prev`). Eine Datei am Ziel wird nur ersetzt, wenn das Verzeichnis ihren Inhalt kennt oder er schon der neue ist. Ihre Nebendateien `.prev` und `.tmp`
 * (die `replaceFileSafely` entfernt und überschreibt) müssen ebenso bekannt sein; eine `.tmp` darf auch zu einem abgebrochenen Schreiben gehören (`pending`).
 */
async function planPackage(adapter: App['vault']['adapter'], page: string, html: Uint8Array, media: readonly PackageFile[]): Promise<PackagePlan | Finding> {
  const dir = vaultDirname(page);
  const targets: Array<[string, Uint8Array]> = [];
  for (const file of media) {
    if (!MEDIA_PATH.test(file.path)) return foreignFinding(file.path);
    targets.push([file.path, file.data]);
  }
  targets.push([PACKAGE_PAGE, html]);

  const manifestPath = joinVaultPath(dir, PACKAGE_MANIFEST);
  const read = async (path: string): Promise<Uint8Array> => new Uint8Array(await adapter.readBinary(path));
  const readText = async (path: string): Promise<string> => new TextDecoder().decode(await read(path));
  let known: PackageManifest = { files: {}, pending: [] };
  if (await adapter.exists(dir)) {
    if ((await adapter.stat(dir))?.type !== 'folder') return foreignFinding(dir);
    const tmp = `${manifestPath}${REPLACE_TMP_SUFFIX}`;
    if (await adapter.exists(tmp)) {
      const text = await readText(tmp);
      if (!(text.startsWith(MANIFEST_HEAD) || MANIFEST_HEAD.startsWith(text))) return foreignFinding(tmp);
    }
    const prev = `${manifestPath}${REPLACE_PREV_SUFFIX}`;
    if ((await adapter.exists(prev)) && readManifest(await readText(prev)) === null) return foreignFinding(prev);
    const bytes = await readBytesOrPrev(adapter, manifestPath);
    if (bytes !== null) {
      const manifest = readManifest(new TextDecoder().decode(bytes));
      if (manifest === null) return foreignFinding(manifestPath);
      known = manifest;
    } else {
      const listed = await adapter.list(dir);
      if (listed.folders.length > 0 || listed.files.some((f) => f !== tmp)) return foreignFinding(dir);
    }
  }
  const same = new Set<string>();
  for (const [name, bytes] of targets) {
    const path = joinVaultPath(dir, name);
    const hashes = known.files[name] ?? [];
    if (await adapter.exists(path)) {
      const have = await read(path);
      if (bytesEqual(have, bytes)) same.add(name);
      else if (!hashes.includes(sha256Hex(have))) return foreignFinding(path);
    }
    const prev = `${path}${REPLACE_PREV_SUFFIX}`;
    if ((await adapter.exists(prev)) && !hashes.includes(sha256Hex(await read(prev)))) return foreignFinding(prev);
    const tmp = `${path}${REPLACE_TMP_SUFFIX}`;
    if ((await adapter.exists(tmp)) && !known.pending.includes(name)) {
      const have = await read(tmp);
      if (!bytesEqual(have, bytes) && !hashes.includes(sha256Hex(have))) return foreignFinding(tmp);
    }
  }
  return { dir, manifestPath, known, targets, same };
}

/** Der Befund, mit dem ein Lauf das Paket ablehnen würde, ohne etwas zu schreiben (Vorschau); `null`, wenn er schreiben darf. */
export async function packageConflict(adapter: App['vault']['adapter'], page: string, html: Uint8Array, media: readonly PackageFile[]): Promise<Finding | null> {
  const plan = await planPackage(adapter, page, html, media);
  return 'code' in plan ? plan : null;
}

/**
 * Schreibt das Paket in den Ordner der `page` und überschreibt nie Fremdes (`planPackage`, alles vor dem ersten Schreiben).
 * - Gelöscht wird nur, was `replaceFileSafely` an eigenen Zwischenfassungen aufräumt: Mediendateien eines früheren Laufs bleiben liegen und im Verzeichnis.
 * - Zuerst das Verzeichnis (alte und neue Prüfsummen, `pending` nennt, was geschrieben wird), dann die Medien, zuletzt die Seite, dann das Verzeichnis mit den neuen.
 *   Nach einem Abbruch erkennt der nächste Lauf seine Reste: das Verzeichnis auch als `.prev`, halbe `.tmp` über `pending`.
 */
async function writePackage(adapter: App['vault']['adapter'], page: string, html: Uint8Array, media: readonly PackageFile[]): Promise<PackageWrite> {
  const plan = await planPackage(adapter, page, html, media);
  if ('code' in plan) return { ok: false, finding: plan };
  const { dir, manifestPath, known, targets, same } = plan;

  const before: Record<string, string[]> = { ...known.files };
  const after: Record<string, string[]> = { ...known.files };
  for (const [name, bytes] of targets) {
    const hash = sha256Hex(bytes);
    before[name] = Array.from(new Set([...(known.files[name] ?? []), hash]));
    after[name] = [hash];
  }
  const writing = targets.map(([name]) => name).filter((name) => !same.has(name));
  const open = known.pending.filter((name) => !targets.some(([target]) => target === name));
  const write = async (path: string, bytes: Uint8Array): Promise<PackageWrite> => {
    const stored = await replaceFileSafely(adapter, path, bytes);
    return stored.ok ? { ok: true } : { ok: false, finding: writeFailure(stored.message) };
  };
  let step = await write(manifestPath, manifestBytes(before, [...open, ...writing]));
  for (const [name, bytes] of targets) {
    if (!step.ok) return step;
    if (!same.has(name)) step = await write(joinVaultPath(dir, name), bytes);
  }
  return step.ok ? write(manifestPath, manifestBytes(after, open)) : step;
}

async function write(plugin: OutputHost, result: ExportResult, entryPath: string): Promise<string> {
  const adapter = plugin.app.vault.adapter;
  const target = outputTarget(plugin);
  const destination = target.destination;
  const html = exportOk(result) ? result.html : undefined;
  const common = pathInput(plugin, entryPath, target);

  if (destination === 'share') {
    if (html === undefined) return resultJson(failed(result), null, t);
    if (result.package !== undefined) {
      // Über das Teilen-Blatt geht das Paket als ZIP ohne Kompression (Spec 10.11).
      const zip = createZip([{ path: PACKAGE_PAGE, data: new TextEncoder().encode(html) }, ...result.package.media]);
      const sent = await writeExportOutput(plugin.app, zip, { ...common, extension: '.zip', mime: MIME_ZIP, destination, share: shareTarget() });
      return resultJson(sent.ok ? result : failed(result, writeFailure(sent.message)), null, t);
    }
    const shared = await writeExportOutput(plugin.app, new TextEncoder().encode(html), { ...common, mime: MIME_HTML, destination, share: shareTarget() });
    if (!shared.ok) return resultJson(failed(result, writeFailure(shared.message)), null, t);
    return resultJson(result, null, t);
  }

  // Ort der Ergebnisdatei: neben der Seite, mit demselben bereinigten Namen. Beim Anhang-Ordner fragt nur ein Lauf mit Seite Obsidian (`getAvailablePathForAttachment` legt den Ordner an); ein gescheiterter Lauf schreibt nur die Ergebnisdatei dorthin, wo `peek` den Ordner nennt.
  const paths = await planPaths(plugin, entryPath, html === undefined ? 'peek' : 'ask');
  const jsonPath = paths?.json ?? null;
  if (paths === null || jsonPath === null) return resultJson(failed(result, writeFailure()), null, t);

  let final = result;
  let outPath: string | null = null;
  if (html !== undefined && result.package !== undefined) {
    const packed = await writePackage(adapter, paths.packagePage, new TextEncoder().encode(html), result.package.media);
    if (packed.ok) outPath = paths.packagePage;
    else final = failed(result, packed.finding);
  } else if (html !== undefined) {
    const written = await writeExportOutput(plugin.app, new TextEncoder().encode(html), { ...common, attachmentPath: paths.html, mime: MIME_HTML, destination });
    if (written.ok && written.destination !== 'share') outPath = written.path;
    else final = failed(result, written.ok ? writeFailure() : writeFailure(written.message));
  } else {
    final = failed(result);
  }

  const json = resultJson(final, outPath, t);
  const stored = await replaceFileSafely(adapter, jsonPath, new TextEncoder().encode(json));
  if (stored.ok) return json;
  // Die Seite liegt (oder der Lauf ist gescheitert), aber die Ergebnisdatei ließ sich nicht schreiben: der Aufrufer erfährt es aus dem Rückgabetext.
  return resultJson({ ...final, findings: [...final.findings, { severity: 'warning', code: CODES.outputWriteFailed, variant: 'result-file', args: [stored.message] }] }, outPath, t);
}
