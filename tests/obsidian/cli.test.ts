// @vitest-environment jsdom
// Die Befehle am Obsidian-CLI gegen den Kit-Mock (`runCli` vertritt das CLI): Vault im Speicher, der Zeichner ersetzt wie in den Tests des Ablaufs, alles andere ist der echte Code.
// Was nur das echte CLI zeigt, wird hier nicht behauptet.
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { App, Plugin as ObsidianPlugin } from 'obsidian';

vi.mock('obsidian', async () => await import('../vendor/kit/obsidian-mock'));

import { Plugin, TFile, TFolder, runCli } from '../vendor/kit/obsidian-mock';
import { registerI18n } from '../../src/i18n/strings';
import HypertextExporterPlugin from '../../src/main';
import { cliState, hypertextCliActions, type CliDeps } from '../../src/obsidian/cli';
import type { HtSettings } from '../../src/obsidian/settings';
import { validateCliEnvelope, validateCliStatus } from '../../src/vendor/kit/cli-contract';
import { getLang, setLang } from '../../src/vendor/kit/i18n';
import { registerCliActions } from '../../src/vendor/kit-obsidian/cli-actions';
import { installObsidianDom } from './dom-polyfill';
import { listing, makeDisk, text } from './fake-adapter';
import { depsOf, hostOf, makeVault } from './pipeline-helpers';

beforeAll(() => {
  installObsidianDom();
  // Obsidians Global für das aktive Fenster; der Statusbefehl fragt dort die Sichtbarkeit.
  (globalThis as unknown as { activeWindow: Window }).activeWindow = window;
});
beforeEach(() => { registerI18n(); setLang('en'); });

const COMMANDS = ['hypertext-exporter:status', 'hypertext-exporter:check-export', 'hypertext-exporter:export', 'hypertext-exporter:insert-recipe'];
/** Echter Lauf und Probelauf. */
const EITHER: Array<Record<string, string>> = [{}, { 'dry-run': 'true' }];
const MANIFEST = { id: 'hypertext-exporter', name: 'Hypertext Exporter', version: '9.9.9' };

const NOTES: Record<string, string> = {
  'trail/trail.md': '---\ntitle: Trail\n---\n\n# Trail\n\nSee [[routes/ridge]] and [[Nowhere]].\n',
  'trail/routes/ridge.md': '# Ridge\n\nUp there.\n',
  'book/book.md': '---\nhypertext:\n  version: 1\n---\n\n# Book\n',
  'book/page.md': '# Page\n',
  'bad/bad.md': '---\nhypertext:\n  version: 7\n---\n\n# Bad\n',
  'Loose.md': '# Loose\n\nText.\n',
  'Broken.md': '---\ntitle: Broken\n\nThe block above never closes.\n',
  'other/Elsewhere.md': '# Elsewhere\n',
};

/** Die Fassung des Vaults aus den Tests des Ablaufs, dazu die Ordner und die Schreibwege, die die Befehle fragen. */
function cliVault(notes: Record<string, string> = NOTES, frontmatter: Record<string, Record<string, unknown>> = { 'book/book.md': { hypertext: { version: 1 } }, 'bad/bad.md': { hypertext: { version: 7 } } }) {
  const files = { ...notes };
  const disk = makeDisk();
  const vault = makeVault(files, frontmatter, disk);
  const raw = vault.app as unknown as { vault: Record<string, (...a: never[]) => unknown>; metadataCache: Record<string, unknown> };
  const tfile = (path: string): TFile => {
    const file = new TFile(path);
    const dir = path.includes('/') ? path.slice(0, path.lastIndexOf('/')) : '';
    file.parent = new TFolder(dir === '' ? '/' : dir);
    return file;
  };
  const has = (p: string): boolean => p in files || disk.files.has(p);
  const isFolder = (p: string): boolean => disk.folders.has(p) && p !== '' || Object.keys(files).some((f) => f.startsWith(`${p}/`));
  const writes: string[] = [];
  Object.assign(raw.vault, {
    getRoot: () => new TFolder('/'),
    getAbstractFileByPath: (p: string) => (has(p) ? tfile(p) : isFolder(p) ? new TFolder(p) : null),
    getFileByPath: (p: string) => (has(p) ? tfile(p) : null),
    getFiles: () => Object.keys(files).map(tfile),
    read: (f: TFile) => Promise.resolve(files[f.path] ?? ''),
    process: (f: TFile, change: (d: string) => string) => {
      writes.push(f.path);
      files[f.path] = change(files[f.path] ?? '');
      return Promise.resolve(files[f.path]);
    },
  });
  return { vault, files, disk, writes, app: vault.app };
}

type V = ReturnType<typeof cliVault>;

function bound(settings: Partial<HtSettings> = {}, over: CliDeps = {}, v: V = cliVault()) {
  const host = { ...hostOf(v.vault, settings), api: {} as unknown };
  const deps: CliDeps = { pipeline: depsOf(v.vault), timers: { setTimeout: (f, ms) => window.setTimeout(f, ms), clearTimeout: (id) => window.clearTimeout(id) }, ...over };
  const plugin = new Plugin(v.app, MANIFEST);
  const registered = registerCliActions(plugin as unknown as ObsidianPlugin, hypertextCliActions(host, deps), { state: () => cliState(host, deps) });
  expect(registered.defects).toEqual([]);
  const call = async (action: string, params: Record<string, string> = {}) => {
    const answer = await runCli(plugin, `hypertext-exporter:${action}`, { ...params, format: 'json' });
    const envelope = JSON.parse(answer) as { ok: boolean; effect?: string; paths?: string[]; data?: Record<string, any>; planned?: { effect: string; paths: string[] }; error?: { code: string; message: string; hint?: string } };
    expect(validateCliEnvelope(envelope)).toEqual([]);
    return envelope;
  };
  return { ...v, plugin, host, deps, registered, call };
}

describe('registration', () => {
  it('onload registers the status command and the three actions, without defects', async () => {
    const v = cliVault();
    const app = { ...(v.app as unknown as Record<string, unknown>), workspace: { on: () => ({}) } };
    const plugin = new HypertextExporterPlugin(app as unknown as App, MANIFEST as never);
    await plugin.onload();
    expect(Object.keys((plugin as unknown as { cliHandlers: object }).cliHandlers)).toEqual(COMMANDS);
    const status = JSON.parse(await runCli(plugin, 'hypertext-exporter:status', { format: 'json' }));
    expect(validateCliEnvelope(status)).toEqual([]);
    expect(validateCliStatus(status)).toEqual([]);
    expect(status.data.state).toMatchObject({ export_destination: 'beside-entry', export_folder: 'exports', api_ready: true });
  });

  it('loads where the app has no CLI', async () => {
    const v = cliVault();
    const app = { ...(v.app as unknown as Record<string, unknown>), workspace: { on: () => ({}) } };
    const plugin = new HypertextExporterPlugin(app as unknown as App, MANIFEST as never);
    (plugin as unknown as { registerCliHandler: unknown }).registerCliHandler = undefined;
    await expect(plugin.onload()).resolves.toBeUndefined();
  });

  it('status says whether the window is visible', async () => {
    const v = cliVault();
    const b = bound({}, { pipeline: depsOf(v.vault, { visibility: { visibilityState: 'hidden' } }) }, v);
    expect((await b.call('status')).data?.state).toMatchObject({ window_visible: false });
  });
});

describe('export', () => {
  it('dry run draws, names page and result file and writes nothing', async () => {
    const b = bound();
    const a = await b.call('export', { folder: 'trail', 'dry-run': 'true' });
    expect(a).toMatchObject({ ok: true, effect: 'none', planned: { effect: 'created', paths: ['trail/trail.html', 'trail/trail.export.json'] } });
    expect(a.data).toMatchObject({ set: 'folder', folder: 'trail', entry_note: 'trail/trail.md', notes: 2, errors: 0 });
    expect(listing(b.disk)).toEqual([]);
    expect(b.vault.drawn.length).toBe(2);
  });

  it('writes what the dry run planned; a second export answers changed', async () => {
    const b = bound();
    const first = await b.call('export', { folder: 'trail' });
    expect(first).toMatchObject({ ok: true, effect: 'created', paths: ['trail/trail.html', 'trail/trail.export.json'] });
    expect(listing(b.disk)).toEqual(['trail/trail.export.json', 'trail/trail.html']);
    const second = await b.call('export', { folder: 'trail' });
    expect(second).toMatchObject({ ok: true, effect: 'changed' });
  });

  it('a note without a recipe is exported alone, one with a recipe stands for its folder', async () => {
    const b = bound();
    expect((await b.call('export', { path: 'Loose.md' })).data).toMatchObject({ set: 'note', notes: 1 });
    expect((await b.call('export', { path: 'book/book.md' })).data).toMatchObject({ set: 'folder', folder: 'book', notes: 2 });
  });

  it('entry= names the entry note of a folder', async () => {
    const b = bound();
    expect((await b.call('export', { folder: 'trail', entry: 'trail/routes/ridge.md', 'dry-run': 'true' })).planned?.paths[0]).toBe('trail/routes/ridge.html');
    expect((await b.call('export', { folder: 'trail', entry: 'Loose.md' })).error?.code).toBe('usage');
    expect((await b.call('export', { folder: 'trail', entry: 'trail/none.md' })).error?.code).toBe('not-found');
    expect((await b.call('export', { path: 'Loose.md', entry: 'Loose.md' })).error?.code).toBe('usage');
    expect(listing(b.disk)).toEqual([]);
  });

  it('writes into the export folder of the settings', async () => {
    const b = bound({ destination: 'folder', destinationFolder: 'pages' });
    expect((await b.call('export', { path: 'Loose.md' })).paths).toEqual(['pages/Loose.html', 'pages/Loose.export.json']);
  });

  it('findings are English whatever the interface language, and limit= cuts the list', async () => {
    const b = bound();
    setLang('de');
    const a = await b.call('export', { folder: 'trail', limit: '1', 'dry-run': 'true' });
    expect(getLang()).toBe('de');
    expect(a.data?.findings_total).toBeGreaterThan(1);
    expect(a.data?.findings).toHaveLength(1);
    setLang('en');
    const english = await b.call('export', { folder: 'trail', limit: '1', 'dry-run': 'true' });
    expect(a.data?.findings).toEqual(english.data?.findings);
    expect((await b.call('export', { folder: 'trail', limit: '0' })).error?.code).toBe('usage');
  });

  it('unknown parameter, missing target, unknown note and the vault root are errors; nothing is written', async () => {
    const b = bound();
    expect((await b.call('export', { path: 'Loose.md', bogus: '1' })).error?.code).toBe('usage');
    expect((await b.call('export')).error?.code).toBe('usage');
    expect((await b.call('export', { path: 'Nope.md' })).error?.code).toBe('not-found');
    expect((await b.call('export', { folder: '/' })).error?.code).toBe('usage');
    expect(listing(b.disk)).toEqual([]);
  });

  it('refuses the share destination and a hidden window before anything is drawn', async () => {
    const share = bound({ destination: 'share' });
    for (const extra of EITHER) expect((await share.call('export', { path: 'Loose.md', ...extra })).error?.code).toBe('refused');
    const v = cliVault();
    const hidden = bound({}, { pipeline: depsOf(v.vault, { visibility: { visibilityState: 'hidden' } }) }, v);
    for (const extra of EITHER) expect((await hidden.call('export', { path: 'Loose.md', ...extra })).error?.code).toBe('refused');
    expect(share.vault.drawn).toEqual([]);
    expect(v.vault.drawn).toEqual([]);
    expect(listing(v.disk)).toEqual([]);
  });

  it('a run with errors answers failed; the dry run writes nothing, the real run only the result file with ok:false', async () => {
    const b = bound();
    const dry = await b.call('export', { path: 'bad/bad.md', 'dry-run': 'true' });
    expect(dry.error?.code).toBe('failed');
    expect(listing(b.disk)).toEqual([]);
    const real = await b.call('export', { path: 'bad/bad.md' });
    expect(real).toMatchObject({ ok: false, effect: 'created', paths: ['bad/bad.export.json'], error: { code: 'failed' } });
    expect(listing(b.disk)).toEqual(['bad/bad.export.json']);
    expect(JSON.parse(text(b.disk, 'bad/bad.export.json') ?? '{}').ok).toBe(false);
    expect(real.data?.errors).toBeGreaterThan(0);
  });

  it('a page that cannot be written answers failed with the write finding', async () => {
    const b = bound();
    b.disk.failOn.push({ op: 'rename', to: 'Loose.html' });
    const a = await b.call('export', { path: 'Loose.md' });
    expect(a.error?.code).toBe('failed');
    expect((a.data?.findings as Array<{ code: string }>).map((f) => f.code)).toContain('output.write-failed');
    expect(b.disk.files.has('Loose.html')).toBe(false);
  });

  it('a folder without a note is refused', async () => {
    const v = cliVault();
    v.disk.folders.add('empty');
    const b = bound({}, {}, v);
    expect((await b.call('export', { folder: 'empty' })).error?.code).toBe('refused');
    expect(listing(v.disk)).toEqual([]);
  });

  it('ends at the deadline with an error and writes nothing, also after the drawing finishes late', async () => {
    const v = cliVault();
    let release: () => void = () => {};
    const slow = new Promise<void>((resolve) => { release = resolve; });
    const base = depsOf(v.vault);
    const draw = base.render?.draw as (...a: unknown[]) => Promise<unknown>;
    const pipeline = { ...base, render: { draw: (async (...a: unknown[]) => { await slow; return draw(...a); }) as never } };
    const b = bound({}, { pipeline, deadlineMs: 20 }, v);
    for (const extra of EITHER) {
      const a = await b.call('export', { path: 'Loose.md', ...extra });
      expect(a.error?.code).toBe('failed');
      expect(a.error?.message).toContain('did not finish');
    }
    release();
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(listing(v.disk)).toEqual([]);
  });
});

describe('check-export', () => {
  it('same after an export, differs after the note changed; writes nothing', async () => {
    const b = bound();
    expect((await b.call('check-export', { path: 'Loose.md' })).error?.code).toBe('not-found');
    await b.call('export', { path: 'Loose.md' });
    const before = listing(b.disk);
    const page = text(b.disk, 'Loose.html');
    expect(await b.call('check-export', { path: 'Loose.md' })).toMatchObject({ ok: true, effect: 'none', data: { status: 'same', same: true, page: 'Loose.html' } });
    b.files['Loose.md'] = '# Loose\n\nOther text.\n';
    const differs = await b.call('check-export', { path: 'Loose.md' });
    expect(differs).toMatchObject({ ok: true, effect: 'none', data: { status: 'differs', same: false } });
    expect(differs.data?.first_diff).toBeGreaterThan(0);
    expect(listing(b.disk)).toEqual(before);
    expect(text(b.disk, 'Loose.html')).toBe(page);
  });

  it('needs one note and knows the limit parameter', async () => {
    const b = bound();
    expect((await b.call('check-export')).error?.code).toBe('usage');
    expect((await b.call('check-export', { folder: 'trail' })).error?.code).toBe('usage');
    expect((await b.call('check-export', { path: 'Loose.md', bogus: 'x' })).error?.code).toBe('usage');
    expect((await b.call('check-export', { path: 'Nope.md' })).error?.code).toBe('not-found');
  });

  it('refuses the share destination, a hidden window, and fails when the fresh run has errors', async () => {
    expect((await bound({ destination: 'share' }).call('check-export', { path: 'Loose.md' })).error?.code).toBe('refused');
    const v = cliVault();
    v.disk.files.set('Loose.html', new TextEncoder().encode('x'));
    v.disk.files.set('bad/bad.html', new TextEncoder().encode('x'));
    const hidden = bound({}, { pipeline: depsOf(v.vault, { visibility: { visibilityState: 'hidden' } }) }, v);
    expect((await hidden.call('check-export', { path: 'Loose.md' })).error?.code).toBe('refused');
    const failed = await bound({}, {}, v).call('check-export', { path: 'bad/bad.md' });
    expect(failed.error?.code).toBe('failed');
  });

  it('ends at the deadline with an error', async () => {
    const v = cliVault();
    v.disk.files.set('Loose.html', new TextEncoder().encode('x'));
    const b = bound({}, { pipeline: { ...depsOf(v.vault), render: { draw: (() => new Promise(() => {})) as never } }, deadlineMs: 20 }, v);
    const a = await b.call('check-export', { path: 'Loose.md' });
    expect(a.error?.code).toBe('failed');
    expect(a.error?.message).toContain('did not finish');
  });
});

describe('insert-recipe', () => {
  it('dry run shows the block and writes nothing', async () => {
    const b = bound();
    const a = await b.call('insert-recipe', { path: 'trail/trail.md', 'dry-run': 'true' });
    expect(a).toMatchObject({ ok: true, planned: { effect: 'changed', paths: ['trail/trail.md'] } });
    expect(a.data?.block).toContain('- folder: routes');
    expect(b.writes).toEqual([]);
  });

  it('without overwrite the real run is refused with the plan; with it the block is inserted once', async () => {
    const b = bound();
    const refused = await b.call('insert-recipe', { path: 'Loose.md' });
    expect(refused.error?.code).toBe('refused');
    expect(b.writes).toEqual([]);
    const done = await b.call('insert-recipe', { path: 'Loose.md', overwrite: 'true' });
    expect(done).toMatchObject({ ok: true, effect: 'changed', paths: ['Loose.md'] });
    expect(b.files['Loose.md']).toContain('hypertext:\n  version: 1');
    expect(b.writes).toEqual(['Loose.md']);
    expect(await b.call('insert-recipe', { path: 'Loose.md', overwrite: 'true' })).toMatchObject({ ok: true, effect: 'unchanged' });
    expect(await b.call('insert-recipe', { path: 'Loose.md' })).toMatchObject({ ok: true, effect: 'unchanged' });
    expect(b.writes).toEqual(['Loose.md']);
  });

  it('refuses front matter it cannot extend, and needs a note', async () => {
    const b = bound();
    expect((await b.call('insert-recipe', { path: 'Broken.md', overwrite: 'true' })).error?.code).toBe('refused');
    expect((await b.call('insert-recipe', { overwrite: 'true' })).error?.code).toBe('usage');
    expect((await b.call('insert-recipe', { folder: 'trail', overwrite: 'true' })).error?.code).toBe('usage');
    expect((await b.call('insert-recipe', { path: 'Loose.md', bogus: '1' })).error?.code).toBe('usage');
    expect(b.writes).toEqual([]);
  });
});
