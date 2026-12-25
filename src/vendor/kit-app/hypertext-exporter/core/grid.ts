// vendored from obsidian-kit@0.171.0, src/apps/hypertext-exporter/core/grid.ts — do not hand-edit; re-vendor via tools/sync-kit.sh
// Zustandsraster (Spec 10.12, Etappe 9): eine Tabelle, deren Zellen außer Kopfzeile und erster Spalte nur Zustandswörter der Bauanleitung tragen, wird zusätzlich als SVG gezeichnet.
// Die Grafik ist eine reine Funktion der Tabelle: Maße sind ganze Zahlen, die Breite der Beschriftung wird aus der Zeichenzahl geschätzt, nichts wird im Browser gemessen.
// Die Tabelle bleibt, eingeklappt unter der Grafik. Zustände unterscheiden sich durch Form und Farbe (Fläche, Umriss, Schraffur, Strich), nie durch Farbe allein; die Schraffur sind Linien,
// keine `url(#…)`-Muster (der Schutzdurchgang nähme sie heraus, und ids müssten über die Seite eindeutig sein).
import { foldCase } from '../../../kit/fold-case';
import { escapeHtmlAttr, escapeHtmlText } from '../../../kit/html-escape';
import { PAGE_TEXTS, type PageLang } from './page-texts';
import type { GridRule } from './types';

const CELL = 28;
const GAP = 2;
const ROW = 34;
const FONT = 14;
const CHAR = 7;
const PAD = 8;

export type Shape = 'full' | 'empty' | 'hatched' | 'dash';
const SHAPES: readonly Shape[] = ['full', 'empty', 'hatched', 'dash'];
/** Namen, die eine Form festlegen (Englisch und Deutsch); andere Zustände bekommen die nächste freie Form in der Reihenfolge der Bauanleitung. */
const NAMED: Readonly<Record<string, Shape>> = { full: 'full', voll: 'full', empty: 'empty', leer: 'empty', hatched: 'hatched', schraffiert: 'hatched', dash: 'dash', strich: 'dash' };
/** Mehr Formen als diese unterscheidet das Raster nicht (`parseRecipe` lehnt mehr Zustände ab). */
export const MAX_GRID_STATES = SHAPES.length;

/** Stil der Raster; die Seite hängt ihn nur an, wenn sie eines trägt. */
export const GRID_STYLE = String.raw`.ht-grid { margin: 1rem 0; overflow-x: auto; }
.ht-grid svg { max-width: none; height: auto; font: ${FONT}px var(--ht-font-body); }
.ht-grid text { fill: var(--ht-text); }
.ht-grid-full { fill: var(--ht-cat-1); stroke: var(--ht-cat-1); }
.ht-grid-empty { fill: none; stroke: var(--ht-text-dim); stroke-width: 2; }
.ht-grid-hatched { fill: none; stroke: var(--ht-cat-2); stroke-width: 2; }
.ht-grid-dash { fill: none; stroke: var(--ht-text-dim); stroke-width: 3; }
.ht-grid-table summary { cursor: pointer; }`;

interface State { shape: Shape; label: string }

function statesOf(rule: GridRule): Map<string, State> {
  const names = Object.keys(rule.states);
  const taken = new Set<Shape>(names.flatMap((n) => {
    const shape = NAMED[foldCase(n)];
    return shape === undefined ? [] : [shape];
  }));
  const free = SHAPES.filter((s) => !taken.has(s));
  const byWord = new Map<string, State>();
  for (const name of names) {
    const shape = NAMED[foldCase(name)] ?? free.shift();
    const words = rule.states[name] ?? [];
    if (shape === undefined || words.length === 0) continue;
    const state: State = { shape, label: words[0] ?? name };
    for (const word of words) byWord.set(foldCase(word.trim()), state);
  }
  return byWord;
}

const text = (el: Element | undefined): string => (el?.textContent ?? '').replace(/\s+/g, ' ').trim();

interface Cell { word: string; state: State }
interface Row { label: string; note: string; cells: Cell[] }
interface Grid { heads: string[]; rows: Row[] }

/** Die Tabelle als Raster, oder `null`, wenn sie keines ist: Kopfzeile, mindestens zwei Spalten und eine Datenzeile, gleiche Zellenzahl, jede Datenzelle ein genanntes Wort. */
function readGrid(table: Element, byWord: ReadonlyMap<string, State>, rule: GridRule): Grid | null {
  const lines = Array.from(table.querySelectorAll('tr')).filter((tr) => tr.closest('table') === table).map((tr) => Array.from(tr.children));
  const [head, ...body] = lines;
  if (head === undefined || head.length < 2 || body.length === 0) return null;
  if (!head.every((c) => c.tagName.toLowerCase() === 'th')) return null;
  const rows: Row[] = [];
  for (const line of body) {
    if (line.length !== head.length) return null;
    const [first, ...rest] = line;
    const cells: Cell[] = [];
    for (const td of rest) {
      const word = text(td);
      const state = byWord.get(foldCase(word));
      if (state === undefined) return null;
      cells.push({ word, state });
    }
    let label = text(first);
    let note = '';
    if (rule.rowNote === 'parentheses') {
      const m = /^(.*\S)\s*\(([^()]*)\)$/.exec(label);
      if (m !== null) { label = (m[1] ?? '').trim(); note = (m[2] ?? '').trim(); }
    }
    rows.push({ label, note, cells });
  }
  return { heads: head.slice(1).map((c) => text(c)), rows };
}

interface Column { group: string; label: string; full: string }

/** Mit `header-prefix` wird das letzte Wort eines Kopfs seine Beschriftung, der Rest die Gruppe, wenn mindestens zwei Spalten nacheinander denselben Rest haben. */
function columnsOf(heads: readonly string[], rule: GridRule): Column[] {
  const split = heads.map((h) => {
    const at = h.lastIndexOf(' ');
    return rule.groupColumns === 'header-prefix' && at > 0 ? { prefix: h.slice(0, at), last: h.slice(at + 1) } : { prefix: '', last: h };
  });
  return split.map((s, i) => {
    const grouped = s.prefix !== '' && (split[i - 1]?.prefix === s.prefix || split[i + 1]?.prefix === s.prefix);
    return grouped ? { group: s.prefix, label: s.last, full: heads[i] ?? '' } : { group: '', label: heads[i] ?? '', full: heads[i] ?? '' };
  });
}

function shapeSvg(shape: Shape, x: number, y: number): string {
  const cls = `class="ht-grid-${shape}"`;
  const box = (inset: number): string => `<rect ${cls} x="${x + inset}" y="${y + inset}" width="${CELL - 2 * inset}" height="${CELL - 2 * inset}" rx="3"/>`;
  if (shape === 'full') return box(0);
  if (shape === 'empty') return box(1);
  if (shape === 'dash') return `<line ${cls} x1="${x + 6}" y1="${y + CELL / 2}" x2="${x + CELL - 6}" y2="${y + CELL / 2}"/>`;
  let out = box(1);
  // Diagonalen im Abstand von 7, auf das Quadrat beschnitten: je Achsenabschnitt `c` die Strecke von (x+c, y) nach links unten.
  for (let c = 7; c < 2 * CELL; c += 7) {
    const x1 = Math.min(c, CELL);
    const y2 = Math.min(c, CELL);
    out += `<line ${cls} x1="${x + x1}" y1="${y + c - x1}" x2="${x + c - y2}" y2="${y + y2}"/>`;
  }
  return out;
}

const textSvg = (x: number, y: number, value: string, anchor: 'start' | 'middle' = 'start'): string =>
  `<text x="${x}" y="${y}"${anchor === 'middle' ? ' text-anchor="middle"' : ''}>${escapeHtmlText(value)}</text>`;

function draw(grid: Grid, rule: GridRule, byWord: ReadonlyMap<string, State>, lang: PageLang): string {
  const columns = columnsOf(grid.heads, rule);
  const labelWidth = Math.max(0, ...grid.rows.map((r) => Math.max(r.label.length, r.note.length) * CHAR)) + PAD;
  // Spaltenbreite: nie schmaler als Zelle und Abstand, sonst so breit wie die Beschriftung.
  const widths = columns.map((c) => Math.max(CELL + GAP, c.label.length * CHAR + PAD));
  // Eine Gruppenbeschriftung, breiter als ihre Spalten, verbreitert sie gleichmäßig.
  for (let i = 0; i < columns.length;) {
    let end = i + 1;
    while (end < columns.length && columns[end]?.group === columns[i]?.group) end++;
    const group = columns[i]?.group ?? '';
    const have = widths.slice(i, end).reduce((a, b) => a + b, 0);
    const need = group === '' ? 0 : group.length * CHAR + PAD;
    if (need > have) for (let k = i; k < end; k++) widths[k] = (widths[k] ?? 0) + Math.ceil((need - have) / (end - i));
    i = end;
  }
  const lefts: number[] = [];
  widths.reduce((x, w) => { lefts.push(x); return x + w; }, labelWidth);
  const gridRight = labelWidth + widths.reduce((a, b) => a + b, 0);
  const grouped = columns.some((c) => c.group !== '');
  const headHeight = (grouped ? ROW / 2 + FONT : FONT) + PAD;
  const rowHeights = grid.rows.map((r) => (r.note === '' ? ROW : ROW + FONT / 2));
  let out = '';
  for (const [i, col] of columns.entries()) {
    out += textSvg((lefts[i] ?? 0) + Math.floor((widths[i] ?? 0) / 2), headHeight - PAD, col.label, 'middle');
    if (col.group !== '' && columns[i - 1]?.group !== col.group) {
      let end = i + 1;
      while (columns[end]?.group === col.group) end++;
      const right = (lefts[end - 1] ?? 0) + (widths[end - 1] ?? 0);
      out += textSvg(Math.floor(((lefts[i] ?? 0) + right) / 2), FONT, col.group, 'middle');
    }
  }
  const counts = new Map<string, number>();
  let y = headHeight;
  for (const [r, row] of grid.rows.entries()) {
    const height = rowHeights[r] ?? ROW;
    out += textSvg(0, y + (row.note === '' ? CELL / 2 + 5 : FONT), row.label);
    if (row.note !== '') out += textSvg(0, y + FONT + FONT + 2, row.note);
    for (const [c, cell] of row.cells.entries()) {
      const x = (lefts[c] ?? 0) + Math.floor(((widths[c] ?? CELL) - CELL) / 2);
      const title = `${row.label} · ${columns[c]?.full ?? ''}: ${cell.word}`;
      out += `<g><title>${escapeHtmlText(title)}</title>${shapeSvg(cell.state.shape, x, y)}</g>`;
      counts.set(cell.state.label, (counts.get(cell.state.label) ?? 0) + 1);
    }
    y += height;
  }
  // Legende: je Zustand einmal, in der Reihenfolge der Bauanleitung, nur vorkommende.
  let lx = 0;
  const seen = new Set<string>();
  for (const state of byWord.values()) {
    if (seen.has(state.label) || !counts.has(state.label)) continue;
    seen.add(state.label);
    out += shapeSvg(state.shape, lx, y + PAD);
    out += textSvg(lx + CELL + 4, y + PAD + CELL / 2 + 5, state.label);
    lx += CELL + 4 + state.label.length * CHAR + 2 * PAD;
  }
  const width = Math.max(gridRight, lx);
  const height = y + PAD + CELL + GAP;
  const t = PAGE_TEXTS[lang].grid;
  const label = `${t.summary(grid.rows.length, columns.length)} ${[...seen].map((s) => `${s}: ${counts.get(s) ?? 0}`).join(', ')}`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}" role="img" aria-label="${escapeHtmlAttr(label)}">${out}</svg>`;
}

/**
 * Zeichnet unter `root` jede Tabelle, die der Regel entspricht (in Notiz-Inhalt, vor den Übersichten): Grafik, darunter dieselbe Tabelle eingeklappt. Verändert `root`; liefert die Zahl der Raster.
 */
export function applyGrids(root: HTMLElement, rule: GridRule, lang: PageLang): number {
  const byWord = statesOf(rule);
  if (byWord.size === 0) return 0;
  const doc = root.ownerDocument;
  let drawn = 0;
  for (const table of Array.from(root.querySelectorAll('table'))) {
    const grid = readGrid(table, byWord, rule);
    if (grid === null) continue;
    const parsed = new DOMParser().parseFromString(draw(grid, rule, byWord, lang), 'image/svg+xml').documentElement;
    const holder = new DOMParser().parseFromString('<div class="ht-grid"></div><details class="ht-grid-table"><summary></summary></details>', 'text/html').body;
    const [box, details] = Array.from(holder.children, (el) => doc.importNode(el, true)) as [Element, Element];
    box.appendChild(doc.importNode(parsed, true));
    (details.firstElementChild as Element).textContent = PAGE_TEXTS[lang].grid.asTable;
    table.replaceWith(box, details);
    details.appendChild(table);
    drawn++;
  }
  return drawn;
}
