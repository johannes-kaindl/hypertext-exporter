// vendored from obsidian-kit@0.164.3, src/apps/hypertext-exporter/obsidian/render.ts — do not hand-edit; re-vendor via tools/sync-kit.sh
// Je Notiz zeichnen (Bauplan Task 6 und 7, Spec 10.2 Schritt 2b bis 5): Vorbehandlung, Zeichnen über das Kit, Einbettungen prüfen, Einfrieren, Schutzdurchgang.
// Gezeichnet wird ausschließlich von `withRenderedNote` (Kit, Bestellung 1): Host, Frist, Mermaid-Wartezeit, Ruhe-Regel und Fenstercheck liegen dort. Hier steht nur,
// was plugin-eigene Typen trägt: die Übersetzung der Kit-Befunde in `Finding`, die Prüfung der Einbettungen gegen die Menge und der Ablauf je Notiz.
import { stripHeading, type App, type TFile } from 'obsidian';
import { CODES, type FindingCode } from '../core/finding-codes';
import type { Finding, Recipe, RunControl, SetNote } from '../core/types';
import { prepareExportMarkdown } from '../../../kit/export-prepare';
import { guardExportTree, MAX_REPARSE_ROUNDS, type ExportGuardFinding } from '../../../kit/export-guard';
import { freezeRenderedDom, type ExportFreezeFinding, type ExportFreezePorts } from '../../../kit/export-freeze';
import { resolveLinkTarget } from '../../../kit-obsidian/resolve-link';
import { imageSourceKind } from '../../../kit/image-source';
import { scanHtml, type HtmlTag } from '../../../kit/html-scan';
import { findInlineCodeSpans } from '../../../kit/code-spans';
import { decodeEntities } from '../../../kit/decode-entities';
import { listAllFences } from '../../../kit/fences';
import { cssLoadsRemote, isLocalRef, LOADING_ATTRS, neutralizeRemoteResources, SRCSET_ATTRS } from '../../../kit/safe-markdown';
import { neutralizeRemoteResourcesInTree } from '../../../kit/remote-resources';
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
 * `<pre><code class="language-x">` in den gezeichneten Baum zurück (Text über `textContent`, vom DOM maskiert) und meldet einen Platzhalter, den es im Baum nicht findet.
 */
function prepareMarkdown(note: SetNote, recipe: Recipe): { markdown: string; frames: ReadonlyMap<string, number>; restore: (root: HTMLElement) => Finding[] } {
  // `prepared.frames` zählt die Rahmen (seit obsidian-kit 0.108.0 je öffnender Marke einen); der Befund nennt aber auch die Namen, deshalb zählt der Ersatztext je Name mit, der nur für öffnende Marken verlangt wird.
  const frames = new Map<string, number>();
  const prepared = prepareExportMarkdown(note.body, {
    codeBlocks: recipe.blocks,
    frameText: (tag) => {
      frames.set(tag, (frames.get(tag) ?? 0) + 1);
      return `\\[${tag}\\]`;
    },
  });
  const restore = (root: HTMLElement): Finding[] => {
    const findings: Finding[] = [];
    const nodes = textNodes(root);
    for (const code of prepared.codes) {
      const hit = nodes.find((n) => n.parentNode !== null && n.data.trim() === code.placeholder);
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
  return { markdown: prepared.markdown, frames, restore };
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
 * Fernquellen (Spec 10.11, `remote_images`): gezeichnet wird am Dokument, dort lädt der Browser jede Adresse, sobald das Element steht. Gemessen 2026-12-23 (Obsidian 1.16.2, lokaler Server): 17 Anfragen ohne Schutz.
 * Zwei Schichten. (1) Im Text wird stillgelegt, was beim ERZEUGEN lädt: jede rohe Marke mit Netz-Adresse (außer dem Ziel eines `<a>`), ein Mermaid-Block, der wirklich lädt (bei `img`, `video`, `audio`, `source` wird nur die Adresse nach `data-ht-remote-*` gelegt, `embedMedia` macht daraus den Hinweis), Bild-Markdown auf Video- und Tweet-Seiten
 * (Obsidian macht daraus sofort ein `iframe`) und Formeln mit MathJax-Befehlen, die laden können (Auslöser des Kits und dazu `url()` oder `mmlToken`; ein erst aus Makros zusammengesetztes `url(` sieht nur noch Schicht 2). (2) Bild-Markdown sonst nimmt ein Beobachter am Host weg. Code (Zaun, eingerückter Block, Code-Spanne) bleibt wörtlich; im Zweifel gilt Text,
 * nicht Code. Grenze: (1) sieht nur den Text dieser Notiz, nicht den eingebetteter Notizen.
 */
const TAG_WINDOW = 256;
const LINE_PREFIX = /^(?:[ \t]*>)*/;
const LIST_MARKER = /^[ \t]*(?:[-*+]|\d+[.)])[ \t]+/;
const HTML_LINE = /^(?:[ \t]*>)*[ \t]*(?:(?:[-*+]|\d+[.)])[ \t]+)?<[a-zA-Z/!?]/;
const RAW_BLOCK = /<(\/?)(?:pre|script|style|textarea)(?=[\s/>]|$)/gi;
const VIDEO_HOST = String.raw`\s*<?\s*(?:https?:)?\/\/(?:[\w-]+\.)*(?:youtube(?:-nocookie)?\.com|youtu\.be|twitter\.com|x\.com)(?=[\/?#)>\s]|$)`;

const indentOf = (text: string): number => (/^[ \t]*/.exec(text)?.[0] ?? '').replace(/\t/g, '    ').length;
const firstUrl = (text: string): string => /(?:https?:)?\/\/[^\s"'()<>,]+/i.exec(text)?.[0] ?? text.slice(0, 200);
const cssRemote = (value: string): boolean => cssLoadsRemote(decodeEntities(value, 'html'), false);

/** Die Marke, die bei `at` beginnt; `null`, wenn dort keine steht. Das Fenster wächst mit der Marke; ist das Budget für lange Marken verbraucht, `'over'`. */
function tagAt(text: string, at: number, budget: { left: number }): { tag: HtmlTag; source: string } | 'over' | null {
  for (let width = TAG_WINDOW; ; width *= 4) {
    if (width > TAG_WINDOW * 16 && (budget.left -= width) < 0) return 'over';
    const part = text.slice(at, at + width);
    const tag = scanHtml(part).tags[0];
    if (tag !== undefined && !tag.closed && at + width < text.length) continue;
    return tag === undefined || tag.from !== 0 ? null : { tag, source: part.slice(0, tag.to) };
  }
}

/** Lädt die Marke etwas aus dem Netz? Beim `<a>` zählt sein Ziel nicht (es braucht einen Klick), ein `style` daran schon. */
function tagLoads(tag: HtmlTag, source: string): boolean {
  if (tag.closing) return false;
  const link = tag.name === 'a' || tag.name === 'area';
  if (tag.attributes.some((a) => cssRemote(a.value))) return true;
  if (link) return false;
  if (tag.name === 'style') return true;
  const remote = (value: string): boolean => !isLocalRef(decodeEntities(value, 'html'), false);
  return tag.attributes.some((a) =>
    (LOADING_ATTRS.has(a.name) && remote(a.value)) ||
    (SRCSET_ATTRS.has(a.name) && a.value.split(/[\s,]+/).some((t) => t !== '' && remote(t))) ||
    ((a.name === 'href' || a.name === 'xlink:href') && remote(a.value))) || neutralizeRemoteResources(source) !== source;
}

/** Elemente, deren Adresse `embedMedia` zu einem Hinweis mit Link macht. */
const PARKABLE = new Set(['img', 'video', 'audio', 'source']);

/** Die Marke mit geparkter Netz-Adresse (`data-ht-remote-src` bzw. `-poster`); `null`, wenn sie danach noch etwas lädt oder nicht so eindeutig ist, dass man sie umschreiben darf. */
function parked(tag: HtmlTag, source: string): string | null {
  if (!tag.closed || !PARKABLE.has(tag.name) || source.indexOf('<', 1) !== -1) return null;
  const remote = (value: string): boolean => imageSourceKind(decodeEntities(value, 'html')) === 'remote';
  let out = `<${tag.name}`;
  let src = '';
  let ownSrc = false;
  for (const a of tag.attributes) {
    const raw = a.from === a.to ? '' : `=${source.slice(a.from, a.to)}`;
    if (a.name === 'srcset') {
      src ||= a.value.split(/[\s,]+/).find(remote) ?? '';
      if (src === '') out += ` ${a.name}${raw}`;
    } else if ((a.name === 'src' || a.name === 'poster') && remote(a.value)) out += ` data-ht-remote-${a.name}${raw}`;
    else {
      ownSrc ||= a.name === 'src';
      out += ` ${a.name}${raw}`;
    }
  }
  if (src !== '' && !out.includes(' data-ht-remote-src=')) out += ` data-ht-remote-src="${src.replace(/"/g, '&quot;')}"`;
  // Ohne Quelle meldet ein Bild nie `load` (siehe `BLANK_IMAGE`).
  if (tag.name === 'img' && !ownSrc) out += ` src="${BLANK_IMAGE}"`;
  out += tag.selfClosing ? ' />' : '>';
  const after = scanHtml(out).tags[0];
  return after === undefined || tagLoads(after, out) ? null : out;
}

/** Die Stellen aller ladenden Marken in `text`, jedes `<` für sich gelesen (eine nie geschlossene Quote verschluckt so keine folgende Marke). Was zu teuer zu lesen ist, gilt als ladend. */
function loadingTags(text: string): { at: number; source: string; tag?: HtmlTag }[] {
  const out: { at: number; source: string; tag?: HtmlTag }[] = [];
  const budget = { left: 4 * text.length + 1_000_000 };
  for (const m of text.matchAll(/<(?=[a-zA-Z])/g)) {
    const hit = tagAt(text, m.index, budget);
    if (hit === 'over') out.push({ at: m.index, source: text.slice(m.index, m.index + 200) });
    else if (hit !== null && tagLoads(hit.tag, hit.source)) out.push({ at: m.index, source: hit.source, tag: hit.tag });
  }
  return out;
}

/** Lädt der Mermaid-Block wirklich? Bildform `img:`, Bild-Markdown, HTML-Marke, `url()` oder `@import`; eine Adresse in Knotentext, Kommentar, `click` oder Titel lädt nicht. */
function mermaidLoads(body: string): boolean {
  for (const m of body.matchAll(/\bimg["']?\s*:\s*(?:"([^"]*)"|'([^']*)'|([^\s,}]+))/gi)) {
    if (!isLocalRef(m[1] ?? m[2] ?? m[3] ?? '', false)) return true;
  }
  return /!\[[^\]\n]*\]\(\s*<?\s*(?:https?:)?\/\//i.test(body) || cssRemote(body) || loadingTags(body).length > 0;
}

/** Zeilen, die Code sind und wörtlich bleiben: Zäune (auch in Liste und Zitat) und eingerückte Blöcke. In einem HTML-Block ist nichts davon Code. Mermaid-Zäune, die laden, werden hier zu `text`. */
function codeLines(lines: string[], markdown: string, onRemoved: (ref: string) => void): { code: Set<number>; html: Set<number> } {
  const code = new Set<number>();
  const html = new Set<number>();
  const fences = new Map(listAllFences(markdown).map((f) => [f.openLine, f]));
  let inHtml = false;
  let raw = 0;
  let afterBlank = true;
  let inIndented = false;
  let listColumn = 0;
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i] ?? '';
    const rest = line.replace(LINE_PREFIX, '').replace(/\r$/, '');
    if (rest.trim() === '') {
      inHtml = false;
      afterBlank = true;
      if (raw > 0) html.add(i);
      continue;
    }
    const fence = fences.get(i);
    // Ein ladender Mermaid-Block wird auch dann still gelegt, wenn er scheinbar in einem HTML-Block steht: die Absatzregeln hier sind gröber als die von Obsidian.
    if (fence !== undefined && /^mermaid(?![\w-])/.test(fence.lang) && mermaidLoads(fence.body)) {
      lines[i] = line.replace(/mermaid/i, 'text');
      onRemoved(firstUrl(fence.body));
    }
    if (fence !== undefined && !inHtml && raw === 0) {
      for (let k = i; k <= fence.closeLine; k++) code.add(k);
      i = fence.closeLine;
      afterBlank = true; // nach Zaun und Überschrift darf ein eingerückter Block ohne Leerzeile folgen
      continue;
    }
    const indent = indentOf(/^[ \t]*>/.test(line) ? rest.replace(/^ /, '') : rest); // hinter `>` gehört ein Leerzeichen zum Zitat
    if (!inHtml && raw === 0 && (afterBlank || inIndented) && indent >= listColumn + 4) {
      code.add(i);
      inIndented = true;
      afterBlank = false;
      continue;
    }
    inIndented = false;
    const marker = LIST_MARKER.exec(rest)?.[0] ?? (/^\[\^[^\]]+\]:/.test(rest) ? '    ' : undefined); // eine Fußnote rückt ihre Absätze wie ein Listenpunkt ein
    if (marker !== undefined) listColumn = Math.max(listColumn, marker.length);
    else if (indent === 0 && afterBlank) listColumn = 0;
    afterBlank = /^#{1,6}[ \t]/.test(rest);
    if (HTML_LINE.test(line)) inHtml = true;
    if (inHtml || raw > 0) html.add(i);
    for (const m of line.matchAll(RAW_BLOCK)) raw = m[1] === '/' ? Math.max(0, raw - 1) : raw + 1;
  }
  return { code, html };
}

/** Zahl der `$`-Läufe ohne `\\` davor (ohne Lookbehind, iOS vor 16.4 kennt keinen). */
const dollarRuns = (text: string): number => text.replace(/\\\$/g, ' ').match(/\$+/g)?.length ?? 0;

/** Die Code-Spannen einer Textzeile. Je Zeile gelesen: eine Spanne über Zeilen gilt als Text. */
function spansOf(line: string): { start: number; end: number }[] {
  const table = /^(?:[ \t]*>)*[ \t]*\|/.test(line);
  return findInlineCodeSpans(line).filter((s) => !table || !line.slice(s.start, s.end).replace(/\\\|/g, '').includes('|'));
}

const normalizedLabel = (label: string): string => label.trim().replace(/\s+/g, ' ').toLowerCase();

/** Ein Stück Text ohne Code-Zeilen: ladende Marken werden geparkt oder verlieren ihr `<`, Bild-Markdown auf Video-Seiten sein `!`. */
function disarmProse(lines: string[], htmlLines: ReadonlySet<number>, offset: number, labels: ReadonlySet<string>, onRemoved: (ref: string) => void): string[] {
  const text = lines.join('\n');
  // Nur zum Lesen: das `>` am Zeilenanfang schließt im Zitat keine Marke. Gleiche Länge, also gleiche Stellen.
  const seen = lines.map((l) => l.replace(LINE_PREFIX, (p) => p.replace(/>/g, ' '))).join('\n');
  // Ein Backtick in einer Marke (`title="`"`) öffnet keine Code-Spanne; dann zählt im ganzen Stück keine.
  const budget = { left: 4 * text.length + 1_000_000 };
  const tagHoldsBacktick = text.includes('`') && Array.from(seen.matchAll(/<(?=[a-zA-Z])/g)).some((m) => {
    const hit = tagAt(seen, m.index, budget);
    return hit === 'over' || (hit !== null && hit.tag.closed && hit.source.includes('`'));
  });
  const spans: { start: number; end: number }[] = [];
  let at = 0;
  lines.forEach((line, i) => {
    if (!tagHoldsBacktick && !htmlLines.has(offset + i)) for (const s of spansOf(line)) spans.push({ start: at + s.start, end: at + s.end });
    at += line.length + 1;
  });
  const inCode = (pos: number): boolean => {
    let low = 0; // Spannen sind geordnet und überlappen nicht
    for (let high = spans.length; low < high;) {
      const mid = (low + high) >> 1;
      if ((spans[mid]?.end ?? 0) <= pos) low = mid + 1;
      else high = mid;
    }
    return pos >= (spans[low]?.start ?? Infinity);
  };
  const edits: { at: number; remove: number; insert: string }[] = [];
  const parkedRanges: { from: number; to: number }[] = [];
  for (const hit of loadingTags(seen)) {
    if (inCode(hit.at)) continue;
    const rewritten = hit.tag === undefined || text.slice(hit.at, hit.at + hit.source.length) !== hit.source ? null : parked(hit.tag, hit.source);
    if (rewritten !== null) {
      // Kein Befund hier: `embedMedia` nennt die Adresse mit Link.
      edits.push({ at: hit.at, remove: hit.source.length, insert: rewritten });
      parkedRanges.push({ from: hit.at, to: hit.at + hit.source.length });
      continue;
    }
    edits.push({ at: hit.at, remove: 1, insert: '&lt;' });
    onRemoved(firstUrl(hit.source));
  }
  let range = 0;
  const strip = (at: number): void => {
    while ((parkedRanges[range]?.to ?? Infinity) <= at) range++;
    if (inCode(at) || at >= (parkedRanges[range]?.from ?? Infinity)) return;
    edits.push({ at, remove: 1, insert: '' });
    onRemoved(firstUrl(text.slice(at, at + TAG_WINDOW * 16)));
  };
  for (const m of text.matchAll(new RegExp(String.raw`!(?=\[(?:[^\[\]\n]|\[[^\[\]\n]*\])*\]\(${VIDEO_HOST})`, 'gi'))) strip(m.index);
  if (labels.size > 0) {
    range = 0;
    for (const m of text.matchAll(/!(?=\[([^[\]\n]*)\](?:\[([^[\]\n]*)\]|(?![([])))/g)) {
      if (labels.has(normalizedLabel(m[2] || (m[1] ?? '')))) strip(m.index);
    }
  }
  let out = '';
  let done = 0;
  for (const e of edits.sort((a, b) => a.at - b.at)) {
    out += text.slice(done, e.at) + e.insert;
    done = e.at + e.remove;
  }
  return (out + text.slice(done)).split('\n');
}

function disarmCreationLoads(markdown: string, onRemoved: (ref: string) => void, onFormulas: () => void): string {
  const lines = markdown.split('\n');
  const { code, html } = codeLines(lines, markdown, onRemoved);
  // Referenz-Definitionen, die auf eine Video-Seite zeigen.
  const definition = new RegExp(String.raw`^(?:[ \t]*>)*[ \t]*\[([^\]\n]+)\]:${VIDEO_HOST}`, 'i');
  const labels = new Set<string>();
  for (const line of lines) {
    const label = definition.exec(line)?.[1];
    if (label !== undefined) labels.add(normalizedLabel(label));
  }
  // Neue Liste statt `splice(…, ...rows)`: die Argumentliste eines Aufrufs ist begrenzt (ab etwa 125.000 Zeilen ein Wurf).
  const out: string[] = [];
  for (let i = 0; i < lines.length;) {
    if (code.has(i)) {
      out.push(lines[i] ?? '');
      i++;
      continue;
    }
    let end = i;
    while (end < lines.length && !code.has(end)) end++;
    for (const row of disarmProse(lines.slice(i, end), html, i, labels, onRemoved)) out.push(row);
    i = end;
  }
  return disarmFormulas(out, onFormulas);
}

/**
 * MathJax lädt aus der Formel selbst. Alles oder nichts, wie im Kit: gibt es einen Auslöser (dessen Urteil, an `$x$` abgelesen) und dazu `url()` oder `mmlToken`, wird jedes `$` zu `＄` (nur `\newcommand` & Co. kostet keine Formeln).
 * Code zählt nicht. Eine Code-Spanne hinter einer offenen Formel (ungerade Zahl von `$`- oder `$$`-Läufen im Absatz davor) ist keine.
 */
function disarmFormulas(lines: string[], onDisarmed: () => void): string {
  const { code } = codeLines([...lines], lines.join('\n'), () => {});
  let open = false;
  const parts = lines.map((line, i) => {
    if (code.has(i) || line.trim() === '') {
      open = false;
      return [{ text: line, code: code.has(i) }];
    }
    const out: { text: string; code: boolean }[] = [];
    let done = 0;
    for (const span of spansOf(line)) {
      const before = line.slice(done, span.start);
      for (let n = dollarRuns(before); n > 0; n--) open = !open;
      out.push({ text: before, code: false }, { text: line.slice(span.start, span.end), code: !open });
      done = span.end;
    }
    const tail = line.slice(done);
    for (let n = dollarRuns(tail); n > 0; n--) open = !open;
    out.push({ text: tail, code: false });
    return out;
  });
  const prose = parts.map((p) => p.filter((x) => !x.code).map((x) => x.text).join(' ')).join('\n').split('\u0000').join('');
  const loads = (/mmlToken/.test(prose) || cssRemote(prose)) && !neutralizeRemoteResources(`$x$\n\n${prose}`).startsWith('$');
  if (!loads || !prose.includes('$')) return lines.join('\n');
  onDisarmed();
  return parts.map((p) => p.map((x) => (x.code ? x.text : x.text.replace(/\$/g, '\uFF04'))).join('')).join('\n');
}

const PARKED_SLOTS: ReadonlyArray<readonly [selector: string, attr: 'src' | 'poster']> = [['img, video, audio, video source, audio source', 'src'], ['video', 'poster']];

/** Ein Pixel als Ersatzquelle eines Bildes: ohne Quelle meldet es nie `load`, und Obsidians Zeichner wartet bis zur Frist (gemessen 2026-12-23: `render.timeout` 10 s). */
const BLANK_IMAGE = 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7';

/** Netz-Adressen der Medien unter `root` nach `data-ht-remote-*` legen (`embedMedia` macht daraus den Hinweis), den Rest der Fernquellen entfernt das Kit. */
function blockRemote(root: Element, onRemoved: (ref: string) => void): void {
  for (const [selector, attr] of PARKED_SLOTS) {
    for (const el of [root, ...Array.from(root.querySelectorAll(selector))]) {
      if (!el.matches(selector)) continue;
      const image = el.tagName === 'IMG';
      const set = image ? (el.getAttribute('srcset') ?? '') : '';
      const own = el.getAttribute(attr) ?? '';
      const value = imageSourceKind(own) === 'remote' ? own : (set.split(/[\s,]+/).find((t) => imageSourceKind(t) === 'remote') ?? '');
      if (value === '') continue;
      el.setAttribute(`data-ht-remote-${attr}`, value);
      if (image) {
        el.removeAttribute('srcset');
        el.setAttribute('src', BLANK_IMAGE);
      } else el.removeAttribute(attr);
    }
  }
  for (const r of neutralizeRemoteResourcesInTree(root).removed) onRemoved(r.ref);
}

/** Der Port `observe` des Zeichners, um den Schutz erweitert. Der Rückruf läuft als Mikroaufgabe nach dem Einfügen und kommt dem Laden zuvor (gemessen an `<img>`, `<video>`, `<audio>`, `source`, `srcset`). */
function guardedObserve(onRemoved: (ref: string) => void): RenderNotePorts['observe'] {
  return (host, onChange) => {
    const Observer = (host.ownerDocument.defaultView as unknown as { MutationObserver: typeof MutationObserver }).MutationObserver;
    const obs = new Observer((records) => {
      const targets = new Set<Element>();
      for (const r of records) {
        const el = r.target.nodeType === 1 ? (r.target as Element) : r.target.parentElement;
        if (el !== null) targets.add(el);
      }
      for (const el of targets) {
        try {
          blockRemote(el, onRemoved);
        } catch {
          el.remove(); // lieber ein fehlender Block als eine Anfrage
        }
      }
      onChange();
    });
    obs.observe(host, { childList: true, subtree: true, attributes: true, characterData: true });
    return () => obs.disconnect();
  };
}

/**
 * Zeichnet eine Notiz. Bei `run.aborted` wird nicht gezeichnet. Der Baum lebt im Kit nur im Rückruf; was den angehängten Baum braucht, geschieht dort,
 * danach geht der Inhalt in einen losgelösten Behälter.
 */
export async function renderNote(app: App, note: SetNote, recipe: Recipe, run: RunControl, deps: RenderDeps = {}): Promise<RenderResult> {
  if (run.aborted) return { root: createDiv(), findings: [] };
  const prepared = prepareMarkdown(note, recipe);
  const blocked = new Set<string>();
  const remember = (ref: string): void => {
    // Schon stillgelegte Reste (`url()`) melden nichts; genannt wird die Adresse, nicht der ganze Stil-Text.
    const url = /(?:https?:)?\/\/[^\s"'()<>,]+/i.exec(ref)?.[0];
    if (url !== undefined) blocked.add(url);
  };
  // Ohne Ausnahme: `remote_images: embed` ist nicht gebaut (`recipe.value-later`), und die Bauanleitung kann aus einer fremden Notiz stammen.
  let formulas = false;
  const markdown = disarmCreationLoads(prepared.markdown, remember, () => { formulas = true; });
  const ports: Partial<RenderNotePorts> = { observe: guardedObserve(remember), ...deps.kit };
  const draw = deps.draw ?? withRenderedNote;
  return draw(
    {
      app,
      markdown,
      sourcePath: note.path,
      ...(deps.doc !== undefined ? { doc: deps.doc } : {}),
      ports,
    },
    (rendered): RenderResult => {
      const findings = rendered.findings.map((f) => translateRenderFinding(f, note.path));
      const root = createDiv();
      if (rendered.findings.some((f) => f.kind === 'window-hidden')) return { root, findings };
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
      if (formulas) findings.push({ severity: 'info', code: CODES.mathShownAsSource, notePath: note.path });
      for (const ref of blocked) findings.push({ severity: 'info', code: CODES.mediaRemoteSkipped, args: [ref], notePath: note.path });
      return { root, findings };
    },
  );
}
