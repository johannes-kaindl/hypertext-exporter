// vendored from obsidian-kit@0.174.0, src/apps/hypertext-exporter/obsidian/render.ts — do not hand-edit; re-vendor via tools/sync-kit.sh
// Je Notiz zeichnen (Bauplan Task 6 und 7, Spec 10.2 Schritt 2b bis 5): Vorbehandlung, Zeichnen über das Kit, Einbettungen prüfen, Einfrieren, Schutzdurchgang.
// Gezeichnet wird ausschließlich von `withRenderedNote` (Kit, Bestellung 1): Host, Frist, Mermaid-Wartezeit, Ruhe-Regel und Fenstercheck liegen dort. Hier steht nur,
// was plugin-eigene Typen trägt: die Übersetzung der Kit-Befunde in `Finding`, die Prüfung der Einbettungen gegen die Menge und der Ablauf je Notiz.
import { stripHeading, type App, type TFile } from 'obsidian';
import { CODES, type FindingCode } from '../core/finding-codes';
import type { Finding, Recipe, RunControl, SetNote } from '../core/types';
import { prepareExportMarkdown } from '../../../kit/export-prepare';
import { codeLinesToLeave, drawWithCode, type Drawn } from '../../../kit/pdf/code-blocks';
import { guardExportTree, MAX_REPARSE_ROUNDS, type ExportGuardFinding } from '../../../kit/export-guard';
import { freezeRenderedDom, type ExportFreezeFinding, type ExportFreezePorts } from '../../../kit/export-freeze';
import { resolveLinkTarget } from '../../../kit-obsidian/resolve-link';
import { RENDER_NOTE_CSS, withRenderedNote, type RenderNoteFinding, type RenderNotePorts } from '../../../kit-obsidian/render-note';
import { renderNoteFindingParts, type RenderNoteStrings } from '../../../kit-obsidian/render-note-strings';

/** Vertrag mit `styles.css`: der Host des Kit-Zeichners braucht diese Regel wortgleich (Test `render.test.ts` prüft es). */
export const RENDER_HOST_CSS = RENDER_NOTE_CSS;

export interface RenderDeps {
  /** Gehört der Zielpfad (einer Notiz) zur Menge des Exports? Ohne Angabe entfällt die Prüfung auf `embed.outside`. */
  inSet?: (path: string) => boolean;
  /** Zeichner; Vorgabe `withRenderedNote` des Kits. Tests reichen einen Ersatz durch. */
  draw?: typeof withRenderedNote;
  /** Dokument des Zeichners und Ports des Kits (Uhr, Beobachter, Sichtbarkeit); nur für Tests. */
  doc?: Document;
  kit?: Partial<RenderNotePorts>;
  /** Port des Einfrierens (Bild und Vergleichsfläche); Vorgabe das Obsidian-Global `createEl`. */
  freezePorts?: ExportFreezePorts;
}

export interface RenderResult {
  /** Losgelöster Baum; der Host des Zeichners ist abgeräumt. Bei Abbruch und bei `render.hidden-window` ist er leer. */
  root: HTMLElement;
  findings: Finding[];
}

/** Pflichtprüfung vor dem ersten Zeichnen (Spec 4b): ein verdecktes oder minimiertes Fenster drosselt den Renderer so stark, dass der Export nicht fertig wird. */
export function assertWindowVisible(doc: Pick<Document, 'visibilityState'> = activeWindow.document): Finding | null {
  if (doc.visibilityState !== 'hidden') return null;
  return { severity: 'error', code: CODES.renderHiddenWindow, args: [] };
}

/** Der Befund-Code des Plugins je Befundart des Zeichners; die Zuordnung Befund → Art und Argumente kommt aus dem Kit (`renderNoteFindingParts`). */
const RENDER_CODES: Record<keyof RenderNoteStrings, FindingCode> = {
  timeout: CODES.renderTimeout,
  failed: CODES.renderFailed,
  mermaidMissing: CODES.renderMermaidMissing,
  notSettled: CODES.renderPlaceholder,
  windowHidden: CODES.renderHiddenWindow,
  metadataNotReady: CODES.renderMetadataNotReady,
  embedMissing: CODES.embedMissing,
};

/** Kit-Befund des Zeichners als `Finding` mit Pfad der Notiz. Nur das verdeckte Fenster hält den Lauf an; bei `metadata-not-ready` lief das Zeichnen trotzdem (eine Abschnitts-Einbettung kann dann die ganze Notiz zeigen). */
export function translateRenderFinding(f: RenderNoteFinding, notePath: string): Finding {
  const { key, args } = renderNoteFindingParts(f);
  return { severity: key === 'windowHidden' ? 'error' : 'warning', code: RENDER_CODES[key], args, notePath };
}

/** Kit-Befund des Einfrierens als `Finding` mit Präfix `freeze.` und Pfad der Notiz. */
export function translateFreezeFinding(f: ExportFreezeFinding, notePath: string): Finding {
  switch (f.kind) {
    case 'canvas-failed':
      return { severity: 'warning', code: CODES.freezeCanvasFailed, args: [f.reason], notePath };
    case 'canvas-blank':
      return { severity: 'warning', code: CODES.freezeCanvasBlank, args: [f.width, f.height], notePath };
    case 'empty-block': {
      const where = f.hint === '' ? f.what : `${f.what}: ${f.hint}`;
      return { severity: 'warning', code: CODES.freezeEmptyBlock, args: [where], notePath };
    }
  }
}

const GUARD_KINDS: readonly ExportGuardFinding['kind'][] = ['element', 'attribute', 'declaration', 'svg', 'comment'];

/**
 * Kit-Befunde des Schutzdurchgangs, je Art zu einem `guard.removed` mit Zahl zusammengefasst (sonst wüchse die Befundliste mit jedem `onclick`).
 * Die Art `reparse` (Kit 0.89.0: der Baum ergab beim erneuten Lesen einen anderen) wird nicht gezählt, sondern einzeln gemeldet: `guard.reparse` als `error`, wenn die Wurzel nach den Runden
 * geleert wurde (`rootEmptied`: die Notiz ist nicht übernommen), sonst als `warning` (die Notiz steht in der Form, die ein Browser aus ihrem Text liest, der Inhalt kann abweichen).
 */
export function translateGuardFindings(found: readonly ExportGuardFinding[], notePath: string, rootEmptied = false): Finding[] {
  const out: Finding[] = [];
  for (const kind of GUARD_KINDS) {
    const hits = found.filter((f) => f.kind === kind);
    if (hits.length === 0) continue;
    const names = new Map<string, number>();
    for (const h of hits) {
      const label = h.name !== undefined ? `${h.element}[${h.name}]` : h.element;
      names.set(label, (names.get(label) ?? 0) + 1);
    }
    const list = Array.from(names, ([label, n]) => (n > 1 ? `${label} ×${n}` : label)).join(', ');
    out.push({
      // Eine abgelehnte Zeichnung fehlt in der Seite und verdient mehr als einen Hinweis.
      severity: kind === 'svg' ? 'warning' : 'info',
      code: CODES.guardRemoved,
      variant: kind,
      args: [hits.length, list],
      notePath,
    });
  }
  if (found.some((f) => f.kind === 'reparse')) {
    // Seit code-kit 0.132.0 entfernt das Kit auch nur einzelne Teile, die nicht zur Ruhe kommen; dann fehlt Inhalt der Notiz wie bei geleerter Wurzel.
    const lost = rootEmptied || found.some((f) => f.kind === 'reparse' && f.detail.startsWith('a part did not settle'));
    out.push(lost
      ? { severity: 'error', code: CODES.guardReparse, args: [MAX_REPARSE_ROUNDS], notePath }
      : { severity: 'warning', code: CODES.guardReparse, variant: 'changed', args: [], notePath });
  }
  return out;
}

/**
 * Schutzdurchgang (Kit-Bestellung 11, Spec 10.2 Schritt 5): Skripte, Ereignis-Attribute, `javascript:`-Ziele und Rahmen aus dem eingefrorenen Baum entfernen.
 * Der Kit-Durchgang verlangt einen Baum ohne Fenster; `root` ist der losgelöste Behälter, nicht der Host des Zeichners.
 */
function protectTree(root: HTMLElement, note: SetNote): Finding[] {
  const hadContent = root.childNodes.length > 0;
  const found = guardExportTree(root);
  // Eine Wurzel, die der Durchgang nach seinen Runden ganz geleert hat, ist nicht von einer Notiz zu unterscheiden, die er leer vorfand; deshalb nur mit Inhalt davor und einem `reparse`.
  return translateGuardFindings(found, note.path, hadContent && root.childNodes.length === 0);
}

/** Alle Textknoten unter `node` in Dokumentreihenfolge (ohne `document`, damit der Baum auch losgelöst durchsucht wird). */
function textNodes(node: Node, out: Text[] = []): Text[] {
  for (const child of Array.from(node.childNodes)) {
    if (child.nodeType === 3) out.push(child as Text);
    else textNodes(child, out);
  }
  return out;
}

/**
 * Vorbehandlung (Kit-Bestellung 21, Spec 10.2 Schritt 2b): rohe Rahmen werden zu Platzhaltern, Codeblöcke und Inline-Abfragen je nach `recipe.blocks` herausgenommen
 * (`none`/`core`/`all` entsprechen den Stellungen des Kits). `markdown` ist der vorbehandelte Text; `restore` setzt die herausgenommenen Blöcke nach dem Zeichnen als
 * `<pre><code class="language-x">` in den gezeichneten Baum zurück (Text über `textContent`, vom DOM maskiert) und meldet einen Platzhalter, den es im Baum nicht findet. `missing` nennt die Zeilen solcher Blöcke, bevor etwas geändert
 * ist: Mit ihnen als `leave` zeichnet {@link renderNote} noch einmal.
 */
function prepareMarkdown(note: SetNote, recipe: Recipe, leave: ReadonlySet<number>): { markdown: string; frames: ReadonlyMap<string, number>; missing: (root: HTMLElement) => number[]; restore: (root: HTMLElement) => Finding[] } {
  // `prepared.frames` zählt die Rahmen (seit obsidian-kit 0.108.0 je öffnender Marke einen); der Befund nennt aber auch die Namen, deshalb zählt der Ersatztext je Name mit, der nur für öffnende Marken verlangt wird.
  const frames = new Map<string, number>();
  const prepared = prepareExportMarkdown(note.body, {
    codeBlocks: recipe.blocks,
    leave,
    frameText: (tag) => {
      frames.set(tag, (frames.get(tag) ?? 0) + 1);
      return `\\[${tag}\\]`;
    },
  });
  // In einer Formel und in Code steht der Platzhalter nicht an seinem Platz: Dort hat Obsidian den Zaun als Text gelesen.
  const placeOf = (nodes: readonly Text[], placeholder: string): Text | undefined => nodes.find((n) => n.parentNode !== null && n.data.trim() === placeholder && n.parentElement?.closest('pre, code, .math') == null);
  const missing = (root: HTMLElement): number[] => {
    const nodes = textNodes(root);
    return codeLinesToLeave(prepared.spans, new Set(prepared.codes.flatMap((code, i) => (placeOf(nodes, code.placeholder) === undefined ? [] : [i]))));
  };
  const restore = (root: HTMLElement): Finding[] => {
    const findings: Finding[] = [];
    const nodes = textNodes(root);
    for (const code of prepared.codes) {
      const hit = placeOf(nodes, code.placeholder);
      if (hit === undefined) {
        findings.push({
          severity: 'warning',
          code: CODES.renderPlaceholderLost,
          ...(code.lang === '' ? { args: [] } : { variant: 'lang', args: [code.lang] }),
          notePath: note.path,
        });
        continue;
      }
      const pre = createEl('pre');
      pre.createEl('code', { text: code.text, ...(code.lang === '' ? {} : { cls: `language-${code.lang}` }) });
      const parent = hit.parentNode as Node;
      // Ein Absatz, der nur den Platzhalter trägt, wird ersetzt; in einer engen Liste steht der Platzhalter ohne Absatz und wird selbst ersetzt.
      const alone = parent.nodeName === 'P' && parent.childNodes.length === 1;
      (alone ? parent : hit).parentNode?.replaceChild(pre, alone ? parent : hit);
    }
    return findings;
  };
  return { markdown: prepared.markdown, frames, missing, restore };
}

/** Rohe Rahmen (`iframe`, `object`, …) ersetzt die Vorbehandlung vor dem Zeichnen durch einen Text wie `[iframe]`; der Leser der Ergebnisdatei soll den Verlust sehen (CORE-DATA-01). Je Notiz ein Befund mit der Zahl. */
export function frameReplacedFinding(frames: ReadonlyMap<string, number>, notePath: string): Finding {
  const total = Array.from(frames.values()).reduce((a, b) => a + b, 0);
  const list = Array.from(frames, ([tag, n]) => (n > 1 ? `${tag} ×${n}` : tag)).sort().join(', ');
  return {
    severity: 'info',
    code: CODES.prepareFrameReplaced,
    ...(total === 1 ? { variant: 'one' } : {}),
    args: total === 1 ? [list] : [total, list],
    notePath,
  };
}

/** Name des Abschnitts oder Blocks, wie Obsidian ihn vergleicht: ohne Sonderzeichen, ohne Groß/Klein. */
function headingKey(text: string): string {
  return stripHeading(text).toLowerCase();
}

/** Fehlt ein Teil des Unterpfads (`#Überschrift`, `#H1#H2`, `#^block`) in der Zielnotiz? Ohne Index (`null`) kein Urteil. */
function sectionMissing(app: App, target: TFile, subpath: string): boolean {
  const cache = app.metadataCache.getFileCache(target);
  if (cache === null) return false;
  const parts = subpath.split('#').filter((p) => p !== '');
  for (const part of parts) {
    if (part.startsWith('^')) {
      if (cache.blocks?.[part.slice(1).toLowerCase()] === undefined) return true;
    } else if (!(cache.headings ?? []).some((h) => headingKey(h.heading) === headingKey(part))) {
      return true;
    }
  }
  return false;
}

/**
 * Prüft die Einbettungen im gezeichneten Baum. Eine Einbettung ohne Ziel (`mod-empty`) meldet schon der Zeichner; sie löst hier zu keiner Datei auf und fällt von selbst heraus. Hier: Notiz-Ziel außerhalb der Menge (`embed.outside`) und
 * Abschnitts- oder Blockziel, das in der Zielnotiz fehlt (`embed.missing-section`; Obsidian bettet dann still die ganze Notiz ein, Spec 4b). Eine Einbettung in einer Einbettung
 * löst gegen die eingebettete Notiz auf, nicht gegen die äußere. Bilder und andere Anhänge gehören nie zur Menge und werden hier übergangen.
 */
function checkEmbeds(app: App, root: HTMLElement, note: SetNote, inSet: ((path: string) => boolean) | undefined): Finding[] {
  const findings: Finding[] = [];
  const resolved = new Map<Element, string>();
  for (const el of Array.from(root.querySelectorAll('.internal-embed'))) {
    const src = el.getAttribute('src');
    if (!src) continue;
    const outer = el.parentElement?.closest('.internal-embed') ?? null;
    const sourcePath = (outer !== null ? resolved.get(outer) : undefined) ?? note.path;
    const found = resolveLinkTarget(app, src, sourcePath);
    if (!found.ok) continue;
    const { file: target, subpath } = found;
    resolved.set(el, target.path);
    if (target.extension !== 'md') continue;
    if (inSet !== undefined && !inSet(target.path)) {
      findings.push({ severity: 'warning', code: CODES.embedOutside, args: [target.path], notePath: note.path });
    }
    if (subpath !== '' && sectionMissing(app, target, subpath)) {
      findings.push({
        severity: 'warning',
        code: CODES.embedMissingSection,
        args: [target.path, subpath],
        notePath: note.path,
      });
    }
  }
  return findings;
}

/**
 * Zeichnet eine Notiz. Bei `run.aborted` wird nicht gezeichnet. Der Baum lebt im Kit nur im Rückruf; was den angehängten Baum braucht, geschieht dort,
 * danach geht der Inhalt in einen losgelösten Behälter.
 */
export async function renderNote(app: App, note: SetNote, recipe: Recipe, run: RunControl, deps: RenderDeps = {}): Promise<RenderResult> {
  if (run.aborted) return { root: createDiv(), findings: [] };
  return drawWithCode((leave, last) => drawNote(app, note, recipe, leave, last, deps));
}

/** Zeichnet einmal; `leave` und `last` wie bei {@link drawWithCode}. */
function drawNote(app: App, note: SetNote, recipe: Recipe, leave: ReadonlySet<number>, last: boolean, deps: RenderDeps): Promise<Drawn<RenderResult>> {
  const prepared = prepareMarkdown(note, recipe, leave);
  const draw = deps.draw ?? withRenderedNote;
  return draw(
    {
      app,
      markdown: prepared.markdown,
      sourcePath: note.path,
      // Ohne Ausnahme (Spec 10.11): `remote_images: embed` ist nicht gebaut (`recipe.value-later`), und die Bauanleitung kann aus einer fremden Notiz stammen.
      remote: 'block',
      ...(deps.doc !== undefined ? { doc: deps.doc } : {}),
      ...(deps.kit !== undefined ? { ports: deps.kit } : {}),
    },
    (rendered): Drawn<RenderResult> => {
      const findings = rendered.findings.map((f) => translateRenderFinding(f, note.path));
      const root = createDiv();
      if (rendered.findings.some((f) => f.kind === 'window-hidden')) return { done: { root, findings } };
      const missing = prepared.missing(rendered.root);
      // Ein Baum, der nicht fertig wurde, sagt über einen fehlenden Platzhalter nichts.
      if (missing.length > 0 && !last && !rendered.findings.some((f) => f.kind === 'render-timeout')) return { leave: missing };
      if (prepared.frames.size > 0) findings.push(frameReplacedFinding(prepared.frames, note.path));
      findings.push(...checkEmbeds(app, rendered.root, note, deps.inSet));
      findings.push(...prepared.restore(rendered.root));
      // Einfrieren am angehängten Baum (der Canvas braucht seinen Inhalt), erst danach löst sich der Inhalt vom Host.
      const frozen = freezeRenderedDom(rendered.root, deps.freezePorts ?? { createEl: (tag) => createEl(tag) });
      // Eine Einbettung ohne Ziel (`mod-empty`) hat der Zeichner schon als `embed.missing` gemeldet; nicht noch einmal als leerer Block.
      const unreported = frozen.findings.filter((f) => !(f.kind === 'empty-block' && f.what === 'embed' && /\bmod-empty/.test(f.hint)));
      findings.push(...unreported.map((f) => translateFreezeFinding(f, note.path)));
      // Erst lösen, dann schützen: der Kit-Durchgang braucht einen Baum, der an keinem Fenster hängt.
      root.append(...Array.from(rendered.root.childNodes));
      findings.push(...protectTree(root, note));
      if (rendered.remote?.mathAsSource) findings.push({ severity: 'info', code: CODES.mathShownAsSource, notePath: note.path });
      for (const [count, code] of [
        [rendered.remote?.diagrams ?? 0, CODES.diagramShownAsSource], [rendered.remote?.covers ?? 0, CODES.baseWithoutCovers], [rendered.remote?.queries ?? 0, CODES.queryShownAsSource],
      ] as const) if (count > 0) findings.push({ severity: 'info', code, args: [String(count)], notePath: note.path });
      for (const ref of rendered.remote?.blocked ?? []) findings.push({ severity: 'info', code: CODES.mediaRemoteSkipped, args: [ref], notePath: note.path });
      return { done: { root, findings } };
    },
  );
}
