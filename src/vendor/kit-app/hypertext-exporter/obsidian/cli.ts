// vendored from obsidian-kit@0.149.0, src/apps/hypertext-exporter/obsidian/cli.ts — do not hand-edit; re-vendor via tools/sync-kit.sh
// The plugin's actions at the Obsidian CLI (`hypertext-exporter:<name>`), under the contract of the kit (`cli-actions`).
// Each action translates parameters into the call the commands make (`runExport`, `writeExport`, `checkExport`, `planRecipe`, `writeRecipe`)
// and the result into an answer. The answers are English and do not go through the interface language; the result file keeps it.
import { normalizePath, TFile, type App } from "obsidian";
import { CODES } from "../core/finding-codes";
import { countFindings, sortFindings } from "../core/findings";
import { exportOk, toResultFinding, type ResultFinding } from "../core/result-file";
import type { ExportResult, ExportScope, Finding, RunControl } from "../core/types";
import { isInFolder } from "../../../kit/folder-scope";
import { CliActionError, cliNumberParam, cliStateText, type CliOutcome } from "../../../kit/cli-contract";
import { errorMessage } from "../../../kit/error-message";
import { getLang, setLang, t } from "../../../kit/i18n";
import { createRunSlot, type RunSlot } from "../../../kit/run-slot";
import { createMacrotaskPause } from "../../../kit/macrotask-pause";
import { withTimeout, type TimeoutResult, type TimeoutTimers } from "../../../kit/timeout";
import { cliMarkdownFile, cliTargetNote, type CliAction, type CliCall } from "../../../kit-obsidian/cli-actions";
import { realClock } from "../../../kit-obsidian/clock";
import { readObsidianLanguage } from "../../../kit-obsidian/plugin-language";
import { planRecipe, writeRecipe, type RecipePlan } from "./insert-recipe";
import { outputPaths, outputTarget, writeCrashedRun, writeExport } from "./output";
import { checkExport, runExport, scopeForCheck, scopeForEntry, type PipelineDeps, type PipelineHost } from "./pipeline";
import { assertWindowVisible } from "./render";

/** How long `export` and `check-export` wait for the drawing before they end with an error. */
export const CLI_DEADLINE_MS = 240_000;
const FINDINGS_LIMIT = 20;
const BLOCK_LIMIT = 40;

/** What the actions need from the plugin; `api` only for the status. */
export interface CliHost extends PipelineHost {
  api: unknown;
  /** The one export lock of the app, shared with the view and the commands (`ActionsHost.exporting`); without it the command line only locks against itself. */
  exporting?: RunSlot;
  /** Brings the findings panel of an open view up to date after a run of the command line; opens nothing. */
  updateFindings?(findings: ResultFinding[]): void;
}

/** Seams for tests. */
export interface CliDeps {
  pipeline?: PipelineDeps;
  timers?: TimeoutTimers;
  deadlineMs?: number;
}

/** What `hypertext-exporter:status` shows: where a page goes, and whether an export could run now. */
export function cliState(host: CliHost, deps: CliDeps = {}): Record<string, unknown> {
  const target = outputTarget(host);
  return {
    export_destination: target.destination,
    export_folder: cliStateText(target.folder),
    theme: cliStateText(host.settings.theme),
    themes_folder: cliStateText(host.settings.themesFolder),
    window_visible: assertWindowVisible(deps.pipeline?.visibility) === null,
    api_ready: host.api !== null,
  };
}

const plural = (n: number, word: string): string => `${n} ${word}${n === 1 ? "" : "s"}`;

/** The sentences of the findings in English. Synchronous, so no other code sees the switched language. */
function inEnglish<T>(work: () => T): T {
  const before = getLang();
  setLang("en");
  try {
    return work();
  } finally {
    setLang(before);
  }
}

interface FindingsAnswer { errors: number; lines: string[]; data: Record<string, unknown> }

function findingsAnswer(findings: Finding[], limit: number): FindingsAnswer {
  const sorted = sortFindings(findings);
  const counts = countFindings(sorted);
  const shown: ResultFinding[] = inEnglish(() => sorted.slice(0, limit).map((f) => toResultFinding(f, t)));
  const lines = shown.map((f) => `${f.severity} ${f.code}${f.notePath === undefined ? "" : ` in ${f.notePath}`}: ${f.message}`);
  if (sorted.length > shown.length) lines.push(`${sorted.length - shown.length} more findings (limit=${limit})`);
  return {
    errors: counts.errors,
    lines,
    data: {
      errors: counts.errors, warnings: counts.warnings, infos: counts.infos, findings_total: sorted.length,
      findings: shown.map((f) => ({
        severity: f.severity, code: f.code, message: f.message,
        ...(f.notePath === undefined ? {} : { note: f.notePath }),
        ...(f.recipePath === undefined ? {} : { recipe_path: f.recipePath }),
      })),
    },
  };
}

const findingsLimit = (call: CliCall): number => cliNumberParam(call.values, "limit", { fallback: FINDINGS_LIMIT, min: 1, max: 500, whole: true });

/** Runs a drawing with a deadline. At the deadline the run is told to abort and its result is dropped; drawing alone writes nothing. */
async function withinDeadline<T>(deps: CliDeps, work: (run: RunControl) => Promise<T>): Promise<TimeoutResult<T>> {
  const pause = createMacrotaskPause();
  let late = false;
  const run: RunControl = { get aborted() { return late; }, pause: () => pause.pause(), progress: () => {} };
  const running = work(run).finally(() => pause.close());
  const result = await withTimeout(running, deps.deadlineMs ?? CLI_DEADLINE_MS, deps.timers ?? realClock);
  if (result.timedOut) {
    late = true;
    running.catch(() => {});
  }
  return result;
}

const seconds = (deps: CliDeps): number => Math.round((deps.deadlineMs ?? CLI_DEADLINE_MS) / 1000);

const HIDDEN = (): CliActionError => new CliActionError(
  "refused", "the Obsidian window is hidden, so the notes would not be drawn", "Bring the window to the front and run it again.",
);

const drewHidden = (findings: Finding[]): boolean => findings.some((f) => f.code === CODES.renderHiddenWindow);

/** How an answer names the set of an export. */
function scopeLabel(scope: ExportScope): string {
  if (scope.kind === "note") return scope.entryPath;
  const folder = scope.folder === "" ? "the whole vault" : `folder ${scope.folder}`;
  return scope.entryPath === "" ? folder : `${folder} (entry note ${scope.entryPath})`;
}

/** The set an export call names: a note (its folder, if it carries a recipe) as in the command, or a folder as in the panel. */
function exportScopeOf(app: App, call: CliCall): ExportScope {
  const target = call.target;
  const entry = call.values["entry"];
  if (target?.kind === "file") {
    if (entry !== undefined) throw new CliActionError("usage", "entry= goes with folder= only", "With path= or file= the note itself is the entry note.");
    return scopeForEntry(app, cliMarkdownFile(target.file).path);
  }
  // `all` is not offered and `folder=/` is refused by the kit; this narrows the type.
  if (target?.kind !== "folder") throw new CliActionError("usage", "export needs a target", "Give path=, file= or folder=.");
  const folder = target.folder.isRoot() ? "" : target.folder.path;
  if (entry === undefined) return { kind: "folder", folder, entryPath: "" };
  const file = app.vault.getAbstractFileByPath(normalizePath(entry));
  if (!(file instanceof TFile)) throw new CliActionError("not-found", `no note at "${entry}"`, "entry= takes the exact path of a note from the vault root.");
  const note = cliMarkdownFile(file);
  if (!isInFolder(note.path, folder, { root: true })) {
    throw new CliActionError("usage", `${note.path} is not in folder ${folder}`, "The entry note has to be a note of the folder, as in the panel.");
  }
  return { kind: "folder", folder, entryPath: note.path };
}

/** What both halves of `export` check before anything is drawn. */
function refuseUnrunnableExport(host: CliHost, deps: CliDeps): void {
  if (outputTarget(host).destination === "share") {
    throw new CliActionError("refused", 'the output destination is "Share / open in another app", which opens a dialog of the system', 'Change "Output destination" in the settings of the plugin to a place in the vault.');
  }
  if (assertWindowVisible(deps.pipeline?.visibility) !== null) throw HIDDEN();
}

const deadlinePassed = (deps: CliDeps, label: string): CliActionError => new CliActionError(
  "failed", `the export of ${label} did not finish within ${seconds(deps)} s; nothing was written`, "Export it in the app, which has no deadline.", { effect: "unchanged" },
);

/** A set without any note to start from: there is no place for a page or a result file. */
function nothingToExport(label: string, result: ExportResult, limit: number): CliActionError {
  const found = findingsAnswer(result.findings, limit);
  return new CliActionError("refused", `there is nothing to export in ${label}`, "Name a folder with Markdown notes.", { data: found.data });
}

/** Where the page and the result file go. Without `mayCreate` nothing is created to tell it (preview); with it, a path that cannot be told otherwise is asked of Obsidian, which creates the attachment folder. */
async function pathsOf(host: CliHost, entryPath: string, mayCreate = false): Promise<{ html: string; json: string }> {
  const paths = (await outputPaths(host, entryPath)) ?? (mayCreate ? await outputPaths(host, entryPath, "ask") : null);
  if (paths === null || paths.json === null) {
    throw new CliActionError("refused", "the output destination of the settings gives no usable path", 'Change "Output destination" in the settings of the plugin (the attachment folder cannot be told without Obsidian creating it).');
  }
  return { html: paths.html, json: paths.json };
}

function setData(scope: ExportScope, result: ExportResult, entryPath: string): Record<string, unknown> {
  return {
    entry_note: entryPath, set: scope.kind, ...(scope.kind === "folder" ? { folder: scope.folder } : {}),
    notes: result.stats.notes, bytes: result.stats.bytes, ...(result.theme === undefined ? {} : { theme: cliStateText(result.theme) }),
  };
}

async function previewExport(host: CliHost, deps: CliDeps, call: CliCall): Promise<CliOutcome> {
  const limit = findingsLimit(call);
  const scope = exportScopeOf(host.app, call);
  const label = scopeLabel(scope);
  refuseUnrunnableExport(host, deps);
  const drawn = await withinDeadline(deps, (run) => runExport(host, scope, run, deps.pipeline));
  if (drawn.timedOut) throw deadlinePassed(deps, label);
  const result = drawn.value;
  if (drewHidden(result.findings)) throw HIDDEN();
  const entry = result.entryPath;
  if (entry === undefined) throw nothingToExport(label, result, limit);
  const found = findingsAnswer(result.findings, limit);
  if (!exportOk(result) || result.html === undefined) {
    // The findings are the news here; an unusable destination must not hide them.
    const failedPaths = await pathsOf(host, entry).catch(() => null);
    throw new CliActionError(
      "failed", `the export of ${label} would stop with ${plural(found.errors, "error")}; no page would be written (a real run only writes ${failedPaths?.json ?? "the result file"} with ok:false)`,
      found.lines[0], { data: { ...setData(scope, result, entry), ...found.data } },
    );
  }
  const paths = await pathsOf(host, entry);
  const replaces = (await host.app.vault.adapter.exists(paths.html)) || (await host.app.vault.adapter.exists(paths.json));
  return {
    summary: `Would export ${label} to ${paths.html} (${plural(result.stats.notes, "note")}, ${result.stats.bytes} bytes${replaces ? ", replacing the files there" : ""}).`,
    details: found.lines,
    effect: replaces ? "changed" : "created",
    paths: [paths.html, paths.json],
    data: { ...setData(scope, result, entry), ...found.data },
  };
}

interface Written { ok: boolean; path: string | null; findings: ResultFinding[] }

async function doExport(host: CliHost, deps: CliDeps, call: CliCall): Promise<CliOutcome> {
  const limit = findingsLimit(call);
  const scope = exportScopeOf(host.app, call);
  const label = scopeLabel(scope);
  refuseUnrunnableExport(host, deps);
  const adapter = host.app.vault.adapter;
  let drawn: TimeoutResult<ExportResult>;
  try {
    drawn = await withinDeadline(deps, (run) => runExport(host, scope, run, deps.pipeline));
  } catch (e) {
    // As the command does: an old result file with ok:true must not survive a run that broke.
    if (scope.entryPath !== "") await writeCrashedRun(host, scope.entryPath, errorMessage(e));
    throw new CliActionError("failed", `the export of ${label} broke off: ${errorMessage(e)}`, scope.entryPath === "" ? "No page was written." : "No page was written; the result file next to the entry note says ok:false.");
  }
  if (drawn.timedOut) throw deadlinePassed(deps, label);
  const result = drawn.value;
  const entry = result.entryPath;
  if (entry === undefined) throw nothingToExport(label, result, limit);
  // A run that writes a page may let Obsidian create the attachment folder; a run that stops before the page does not ask Obsidian for it.
  const writes = exportOk(result) && result.html !== undefined;
  let paths: { html: string; json: string };
  try {
    paths = await pathsOf(host, entry, writes);
  } catch (e) {
    if (writes) throw e;
    // A run that stopped reports its findings, not the unusable destination.
    const stopped = findingsAnswer(result.findings, limit);
    throw new CliActionError(
      "failed", `the export of ${label} failed with ${plural(stopped.errors, "error")}; no page was written`,
      stopped.lines[0], { data: { ...setData(scope, result, entry), ...stopped.data } },
    );
  }
  const hadPage = await adapter.exists(paths.html);
  const hadResult = await adapter.exists(paths.json);
  const written = JSON.parse(await writeExport(host, result, entry)) as Written;
  host.updateFindings?.(written.findings);
  const writeFailed = written.findings.some((f) => f.code === CODES.outputWriteFailed);
  const found = findingsAnswer(
    writeFailed ? [...result.findings, { severity: written.ok ? "warning" : "error", code: CODES.outputWriteFailed, variant: written.ok ? "result-file" : "no-path", args: written.ok ? [paths.json] : [] }] : result.findings,
    limit,
  );
  const data = { ...setData(scope, result, entry), ...found.data };
  if (!written.ok) {
    const stored = await adapter.exists(paths.json);
    throw new CliActionError(
      "failed", `the export of ${label} failed with ${plural(found.errors, "error")}; no page was written${stored ? ` (${paths.json} says ok:false)` : ""}`,
      found.lines[0], { effect: stored ? (hadResult ? "changed" : "created") : "unknown", ...(stored ? { paths: [paths.json] } : {}), data },
    );
  }
  const page = written.path ?? paths.html;
  const replaced = hadPage || hadResult;
  return {
    summary: `Exported ${label} to ${page} (${plural(result.stats.notes, "note")}, ${result.stats.bytes} bytes${replaced ? ", replacing the files there" : ""}).`,
    details: found.lines,
    effect: replaced ? "changed" : "created",
    paths: writeFailed ? [page] : [page, paths.json],
    data,
  };
}

async function runCheck(host: CliHost, deps: CliDeps, call: CliCall): Promise<CliOutcome> {
  const limit = findingsLimit(call);
  const note = cliTargetNote(call);
  const nothingKept = (): CliActionError => new CliActionError("refused", 'the output destination is "Share / open in another app": there is no page in the vault to compare with', 'Change "Output destination" in the settings of the plugin to a place in the vault.');
  if (outputTarget(host).destination === "share") throw nothingKept();
  const scope = await scopeForCheck(host, note.path);
  const drawn = await withinDeadline(deps, (run) => checkExport(host, scope, run, deps.pipeline));
  const late = (): CliActionError => new CliActionError("failed", `the check of ${note.path} did not finish within ${seconds(deps)} s`, "Run Check HTML export in the app, which has no deadline.");
  if (drawn.timedOut) throw late();
  const check = drawn.value;
  if (!drewHidden(check.findings) && (check.status === "same" || check.status === "differs" || check.status === "failed")) {
    host.updateFindings?.(check.findings.map((f) => toResultFinding(f, t)));
  }
  const found = findingsAnswer(check.findings, limit);
  const data = { note: note.path, set: scope.kind, status: check.status, page: check.path, ...found.data };
  switch (check.status) {
    case "same":
      return { summary: `${check.path} is the same as a fresh export of ${scopeLabel(scope)}.`, details: found.lines, effect: "none", data: { ...data, same: true } };
    case "differs":
      return {
        summary: `${check.path} differs from a fresh export of ${scopeLabel(scope)}, starting at byte ${check.firstDiff ?? 0}.`,
        details: found.lines, effect: "none", data: { ...data, same: false, first_diff: check.firstDiff ?? 0 },
      };
    case "no-export":
      throw new CliActionError("not-found", `there is no export of ${note.path} to compare (expected ${check.path})`, "Run hypertext-exporter:export first.");
    case "nothing-to-compare":
      throw nothingKept();
    case "cancelled":
      throw late();
    case "failed":
      if (drewHidden(check.findings)) throw HIDDEN();
      throw new CliActionError("failed", `a fresh export of ${scopeLabel(scope)} stops with ${plural(found.errors, "error")}, so ${check.path} was not compared`, found.lines[0], { data });
  }
}

const UNSAFE = (path: string): CliActionError => new CliActionError(
  "refused", `the front matter of ${path} cannot be extended safely; nothing was written`, "Repair the block in the note first.",
);

const kept = (path: string): CliOutcome => ({ summary: `${path} already has a hypertext: block; it stays as it is.`, effect: "unchanged", data: { note: path } });

function recipeOutcome(path: string, plan: Exclude<RecipePlan, { state: "exists" }>, preview: boolean, limit: number): CliOutcome {
  const lines = ["hypertext:", ...plan.block.split("\n")];
  const shown = lines.slice(0, limit);
  return {
    summary: preview ? `Would add this recipe to the front matter of ${path}.` : `Added the export recipe to the front matter of ${path}.`,
    details: [...shown, ...(lines.length > shown.length ? [`${lines.length - shown.length} more lines (limit=${limit})`] : [])],
    effect: "changed",
    paths: [path],
    data: { note: path, block: shown.join("\n"), block_lines: lines.length },
  };
}

async function recipeStep(app: App, call: CliCall, write: boolean): Promise<CliOutcome> {
  const limit = cliNumberParam(call.values, "limit", { fallback: BLOCK_LIMIT, min: 1, max: 500, whole: true });
  const note = cliTargetNote(call);
  const plan = await planRecipe(app, note, readObsidianLanguage() ?? "en");
  if (plan.state === "exists") return kept(note.path);
  if (plan.state === "unsafe") throw UNSAFE(note.path);
  if (!write) return recipeOutcome(note.path, plan, true, limit);
  const outcome = await writeRecipe(app, note, plan.block);
  if (outcome === "exists") return kept(note.path);
  if (outcome === "failed") throw UNSAFE(note.path);
  return recipeOutcome(note.path, plan, false, limit);
}

/** The actions of this plugin. The settings are read once per call. */
export function hypertextCliActions(plugin: CliHost, deps: CliDeps = {}): CliAction[] {
  // A call works on one reading of the settings: a destination changed while the notes are drawn does not redirect the run.
  const host = (): CliHost => ({ app: plugin.app, settings: { ...plugin.settings }, manifest: plugin.manifest, api: plugin.api, updateFindings: (f) => plugin.updateFindings?.(f) });
  // The CLI runs calls side by side; two exports would draw and write over each other, so the second one is turned away.
  const exporting = plugin.exporting ?? createRunSlot();
  const oneAtATime = async (call: CliCall): Promise<CliOutcome> => {
    const slot = exporting.begin();
    if (slot === null) throw new CliActionError("refused", "an export is already running; nothing was written", "Wait for its answer and run it again.", { effect: "unchanged" });
    try {
      return await doExport(host(), deps, call);
    } finally {
      slot.finish();
    }
  };
  const limit = { name: "limit", value: "<n>", description: `How many findings to list (default ${FINDINGS_LIMIT}).` };
  const waits = `The answer comes when the notes are drawn; after ${CLI_DEADLINE_MS / 1000} s the command ends with an error.`;
  return [
    {
      name: "check-export",
      description: `Draw the export of a note again and compare it byte for byte with the page at the destination; writes nothing. ${waits}`,
      writes: false,
      scope: ["path", "file"],
      params: [limit],
      run: (call) => runCheck(host(), deps, call),
    },
    {
      name: "export",
      description: "Export a note (with a hypertext: block: its folder) or a folder as one HTML page with its result file; files of the same name are replaced. "
        + `${waits} After that nothing is written.`,
      writes: true,
      dryRun: true,
      scope: ["path", "file", "folder"],
      params: [{ name: "entry", value: "<vault-path>", description: "With folder=: the entry note; without it the folder note, else the first note." }, limit],
      writesTo: { description: "The destination of the settings (beside the entry note, or the export folder): <name>.html and <name>.export.json.", state: "export_destination" },
      preview: (call) => previewExport(host(), deps, call),
      run: oneAtATime,
    },
    {
      name: "insert-recipe",
      description: "Add the starting export recipe (the hypertext: block) to the front matter of a note; an existing block stays. The app asks first, so a real run needs the switch overwrite.",
      writes: true,
      dryRun: true,
      confirm: "overwrite",
      scope: ["path", "file"],
      params: [{ name: "limit", value: "<n>", description: `How many lines of the block to show (default ${BLOCK_LIMIT}).` }],
      preview: (call) => recipeStep(call.app, call, false),
      run: (call) => recipeStep(call.app, call, true),
    },
  ];
}
