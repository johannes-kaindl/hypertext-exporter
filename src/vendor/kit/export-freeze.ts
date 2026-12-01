// vendored from obsidian-kit@0.115.0, src/pure/export-freeze.ts — do not hand-edit; re-vendor via tools/sync-kit.sh
// export-freeze.ts — einen von Obsidian gezeichneten Baum für eine STATISCHE Seite einfrieren: Canvas wird Bild, Bedienelemente und Arbeitsklassen fallen, Kontrollkästchen werden gesperrt, leer gebliebene Blöcke stehen im Befund.
// Kein `obsidian`-Import.
//
// Warum hier und nicht in code-kit (erste Frage aus AGENTS.md): der Vertrag liest Obsidians gerendertes DOM (Messung 4a der Spec hypertext-exporter, 2026-11-18, Obsidian 1.15.1): im Ergebnis stehen der Kopierknopf im Codeblock
// (`button.copy-code-button`) und die Arbeitsklasse `node-insert-event`, Aufgabenlisten tragen bedienbare Kontrollkästchen, ein Plugin-Block (`div.block-language-*`) kann leer bleiben. Dieselbe Art Annahme trägt `pdf/dom-to-ir`.
// Gesehen, nicht übernommen: 3d-codeblocks `viewport.ts` `capturePoster` (Standbild nur für die eigene Anzeige, wirft bei einem Canvas ohne Kontext nicht, liefert aber kein Urteil).
//
// Regeln (Spec 10.2 Schritt 4):
//  - `<canvas>` → `<img src="data:image/png;base64,…">` gleicher Pixelmaße (`width`, `height` aus dem Canvas, nicht aus dem Stil), `class`, `style` und `aria-label` (als `alt`) wandern mit. Scheitert `toDataURL` (ein verfärbter Canvas wirft
//    SecurityError; ein Canvas ohne Fläche liefert `data:,`), wird der Canvas ENTFERNT (er bliebe in einer Datei leer) und es steht ein Befund `canvas-failed` da.
//    Gleicht das Bild einer frischen Fläche gleicher Maße (ein WebGL-Puffer ohne `preserveDrawingBuffer` ist nach dem Zeichnen leer), steht `canvas-blank` im Befund und das Bild bleibt (Layout); Abnahme des 3D-Canvas ist „Bild nicht leer“.
//  - Bedienelemente fallen mit ihrem Element: `button.copy-code-button` immer, dazu die Liste unten; Arbeitsklassen (`node-insert-event`, …) fallen von ihrem Element, das Element bleibt.
//  - Kontrollkästchen `input[type=checkbox]` bekommen `disabled`, und ihr Zustand wird vom Eigenschaftswert (`checked`) ins Attribut geschrieben (Obsidian setzt die Eigenschaft; ohne das Attribut zeigt `innerHTML` jede Aufgabe offen).
//  - Leer gebliebene Blöcke (`mermaid` ohne `svg`, `div.block-language-*`, Einbettungen, `pre`, verbliebene Platzhalter `.is-loading`) ohne sichtbaren Text und ohne Bild, `svg`, `canvas`, `video`, `audio`, `table`, `iframe`, `object` stehen im Befund
//    `empty-block` (der Block bleibt stehen: ihn zu löschen verschwiege den Verlust).
//  - Notiz-Einbettungen werden parser-stabil (Bestellung hypertext-exporter, 2026-11-25; gemessen dort an Obsidian 1.15.1, Mac und iPhone gleich): Obsidian zeichnet `![[notiz#Abschnitt]]` als
//    `<p><span class="internal-embed markdown-embed …"><div class="embed-title …"></div><div class="markdown-embed-content">…</div></span></p>`. Ein HTML-Parser schließt das `<p>` vor dem ersten `<div>`,
//    der Rundlauf aus code-kit `guardExportTree` meldet `reparse` und die Seite trägt ein leeres `<span>`, den Inhalt dahinter und ein leeres `<p></p>`. Deshalb: ein `span.internal-embed` oder
//    `span.markdown-embed` mit einem Blockkind (`EMBED_BLOCK_CHILDREN`) wird zu einem `div` mit denselben Attributen und denselben Kindern; steht dieses `div` in einem `<p>` oder in einem Inline-Element
//    (`INLINE_WRAPPERS`), wird jeder solche Vorfahr bis zum ersten Block an der Einbettung geteilt: der Teil davor und der Teil danach bleiben je eine flache Kopie des Vorfahren (dieselben Attribute), eine Hälfte
//    ohne Element und mit nur HTML-Leerraum (Leerzeichen, Tab, LF, FF, CR; nicht `trim()`, das zwanzig weitere Zeichen kennt) fällt weg. Ein `<p>`, das nur die Einbettung trägt, wird so durch sie ersetzt.
//    Bild-Einbettungen (`span.internal-embed.image-embed` mit nur `img`) haben kein Blockkind und bleiben, wie sie sind. Vorlage: epub-exporter `src/core/dom-to-xhtml.ts` `splitAroundBlocks` (0beec91,
//    EPUBCheck 0 Fehler): dieselbe Teilung um Blöcke, gleiches Verwerfen leerer Läufe, auch durch Inline-Hüllen hindurch. Unterschiede mit Grund: epub-exporter serialisiert XHTML mit Attribut-Weißliste und lässt die
//    Einbettungs-Hülle fallen; hier bleibt sie als `div` mit allen Attributen, weil die Seite Obsidians Stil (`.markdown-embed`, `.internal-embed`) trägt und der Schutz danach über denselben Baum geht.
//    Der Schritt lockert den Schutz nicht: `guardExportTree` läuft danach unverändert, und es entstehen nur Elementnamen und Attribute, die im Baum schon standen (`div` steht in jeder Notiz-Einbettung, die
//    Hälften sind flache Kopien; `tests/export-freeze-embed.test.ts` vergleicht beides vor und nach).
//    Review op39 (Welle 39, Pilot `freeze-angriff`, code-kit `guardExportTree` 0.94.0 im echten Chromium): der Schutz meldet nach dem Freeze keine Befundart weniger, jedes Ergebnis ist ein Fixpunkt.
//    Eine geteilte Hülle trägt ihre Attribute in beiden Hälften, eine `id` steht dann zweimal: dasselbe tut Chromiums Parser selbst, wenn er ein `<a id>` um einen Block neu öffnet (gemessen am rohen HTML einer Notiz).
//    Grenzen: Hälften nur aus Kommentaren fallen mit weg; Inhalt eines `<template>` wird nicht gehoben (der Schutz meldet ihn als `reparse`); eine Einbettung in einem Element außerhalb von `INLINE_WRAPPERS`
//    (`button`, `label`) bleibt im `<p>` (dort stabil). Laufzeit: quadratisch in der Zahl der Einbettungen eines Absatzes (gemessen: 1000 in einem Absatz 0,2 s, 4000 3,6 s; unter 200 Inline-Hüllen 1000 7,7 s).
// Idempotent. Das Bild entsteht über den Port `createEl` (Obsidian-Global `createEl`; `document.createElement` verletzt die Store-Regel `prefer-create-el`).

import { errorMessage } from "./error-message";

export interface ExportFreezePorts {
  /** Ein neues Element: `img` für das Bild, `canvas` für den Vergleich mit einer leeren Fläche gleicher Maße, `div` für eine Notiz-Einbettung mit Blockinhalt (seit Welle 38). */
  createEl(tag: "img" | "canvas" | "div"): HTMLElement;
}

export interface ExportFreezeOptions {
  /** Weitere Selektoren, deren Treffer samt Inhalt fallen (zusätzlich zu `FREEZE_CONTROL_SELECTORS`). */
  controlSelectors?: string[];
  /** Weitere Arbeitsklassen, die vom Element fallen (zusätzlich zu `FREEZE_WORK_CLASSES`); nur einfache Namen (Buchstaben, Ziffern, `_`, `-`), andere werden übergangen. */
  workClasses?: string[];
}

export type ExportFreezeFinding =
  /** Der Canvas konnte nicht in ein Bild gewandelt werden; er ist entfernt. `reason` ist die Meldung der Ausnahme oder `empty`. */
  | { kind: "canvas-failed"; reason: string }
  /** Das Bild ist leer: es gleicht Pixel für Pixel einer frischen Fläche gleicher Maße (ein WebGL-Puffer ohne `preserveDrawingBuffer` ist nach dem Zeichnen so leer). Das Bild bleibt stehen, damit die Seite ihr Layout behält. */
  | { kind: "canvas-blank"; width: number; height: number }
  /** Ein Block ist leer geblieben. `what`: `mermaid`, `plugin-block`, `embed`, `code`, `placeholder`; `hint` ist die Klassenliste des Elements. */
  | { kind: "empty-block"; what: "mermaid" | "plugin-block" | "embed" | "code" | "placeholder"; hint: string };

export interface ExportFreezeResult {
  canvases: number;
  /** Wie viele Bedienelemente (samt Inhalt) entfernt wurden; ein Element in einem entfernten zählt mit. */
  removed: number;
  /** Wie viele Kontrollkästchen gesperrt wurden. */
  checkboxes: number;
  /** Wie viele Notiz-Einbettungen mit Blockinhalt von `span` zu `div` wurden (seit Welle 38). */
  embeds: number;
  findings: ExportFreezeFinding[];
}

/** Kopierknopf (gemessen 1.15.1, `MarkdownRenderer.render`: ein Knopf je Codeblock, `lucide-copy`) und die Bedienelemente der Lese- und Vorschauansicht, die Obsidians Skript bedient und eine Datei nicht (Namen aus Obsidians `app.css`; die Bases-Namen sind am gerenderten Block gemessen). Pilot `freeze`, 2026-11-19: in `MarkdownRenderer.render` einer Notiz mit Überschriften, verschachtelter Liste, Aufgabenliste, Einbettung und Codeblock steht NUR `copy-code-button`; die übrigen vier Namen kamen nicht vor (sie gehören der Lese-Ansicht, nicht dem Renderer) und stehen als Netz da. */
export const FREEZE_CONTROL_SELECTORS: readonly string[] = [
  "button.copy-code-button", ".edit-block-button", ".collapse-indicator", ".heading-collapse-indicator", ".list-collapse-indicator",
  // Bases (gemessen 1.15.1, Besteller hypertext-exporter, Etappe 0): jeder Block trägt seine ganze Bedienoberfläche (rund 6,5 KB): Kopf mit Toolbar, Suchzeile, Sortierknopf und Spaltengriff. Die Tabelle bleibt;
  // die Zählung „N results“ der Toolbar geht mit (die Zeilen der Tabelle sind sie).
  ".bases-header", ".bases-search-row", ".bases-table-header-sort", ".bases-table-header-resizer",
];
/** Arbeitsklassen (gemessen 1.15.1: `node-insert-event`). */
export const FREEZE_WORK_CLASSES: readonly string[] = ["node-insert-event"];

/** Kinder, die eine Einbettung zum Block machen (Bestellung hypertext-exporter: die Formen, vor denen ein HTML-Parser ein offenes `<p>` schließt und die eine Notiz-Einbettung trägt). */
export const EMBED_BLOCK_CHILDREN: readonly string[] = ["div", "p", "h1", "h2", "h3", "h4", "h5", "h6", "ul", "ol", "table", "pre", "section", "blockquote"];
/** `<p>` und die Inline-Elemente, die um eine Block-Einbettung herum geteilt werden (die Phrasing-Elemente, die Obsidians Markdown erzeugt, dazu die übrigen gängigen). */
const INLINE_WRAPPERS = new Set(["p", "span", "a", "em", "strong", "b", "i", "u", "s", "del", "ins", "mark", "code", "sub", "sup", "small", "q", "cite", "abbr", "kbd", "samp", "var", "dfn", "time", "data", "bdi", "bdo"]);
/** Der Name, den eine Block-Einbettung bekommt. Als Konstante, weil die Store-Regel `prefer-create-el` jeden Aufruf `….createEl("div")` auf `createDiv()` umlenken will; der Port ist aber die
 *  `createEl` des Aufrufers (Obsidians Global) und kennt kein `createDiv`, ein zweiter Port bräche jeden Aufrufer. Das Element ist dasselbe. */
const EMBED_WRAPPER = "div";
/** HTML-Leerraum (WHATWG „ASCII whitespace“), nicht `\s`. */
const HTML_BLANK = /^[ \t\n\f\r]*$/;

function hasBlockChild(el: Element): boolean {
  return Array.from(el.children).some((c) => EMBED_BLOCK_CHILDREN.includes(c.tagName.toLowerCase()));
}

/** Ein Teil ohne Element und mit nur HTML-Leerraum ist leer. */
function isEmptyPart(nodes: readonly Node[]): boolean {
  return nodes.every((n) => n.nodeType !== 1 && (n.nodeType !== 3 || HTML_BLANK.test(n.textContent ?? "")));
}

/** Hängt `nodes` einzeln an `target`. Kein Spread (`append(...nodes)`): ab rund 150 000 Knoten wirft V8 „Maximum call stack size exceeded“ (gemessen im Review op39, Welle 39, Chromium in Obsidian 1.15.1). */
function moveAll(target: Element, nodes: readonly Node[]): void {
  for (const n of nodes) target.append(n);
}

/** Teilt `parent` an `child`: davor und danach je eine flache Kopie von `parent` (keine leere), `child` dazwischen. */
function splitAround(parent: Element, child: Element): void {
  const kids = Array.from(parent.childNodes);
  const at = kids.indexOf(child);
  const before = kids.slice(0, at);
  const after = kids.slice(at + 1);
  if (!isEmptyPart(before)) {
    const head = parent.cloneNode(false) as Element;
    moveAll(head, before);
    parent.before(head);
  }
  parent.before(child);
  if (!isEmptyPart(after)) {
    const tail = parent.cloneNode(false) as Element;
    moveAll(tail, after);
    parent.before(tail);
  }
  parent.remove();
}

function liftEmbeds(root: ParentNode, ports: ExportFreezePorts): number {
  let count = 0;
  for (const span of Array.from(root.querySelectorAll("span.internal-embed, span.markdown-embed"))) {
    if (!hasBlockChild(span)) continue;
    const div = ports.createEl(EMBED_WRAPPER);
    for (const a of Array.from(span.attributes)) div.setAttribute(a.name, a.value);
    moveAll(div, Array.from(span.childNodes));
    span.replaceWith(div);
    count += 1;
    for (let parent = div.parentElement; parent !== null && parent !== root && INLINE_WRAPPERS.has(parent.tagName.toLowerCase()); parent = div.parentElement) splitAround(parent, div);
  }
  return count;
}

const VISIBLE_CONTENT = "img, svg, canvas, video, audio, table, iframe, object";

type EmptyWhat = Extract<ExportFreezeFinding, { kind: "empty-block" }>["what"];

function emptyBlockKind(el: Element): EmptyWhat | null {
  const cls = el.classList;
  if (cls.contains("is-loading")) return "placeholder";
  if (cls.contains("mermaid")) return "mermaid";
  if (cls.contains("internal-embed") || cls.contains("markdown-embed")) return "embed";
  if (el.tagName === "PRE") return "code";
  for (const c of Array.from(cls)) if (c.startsWith("block-language-")) return "plugin-block";
  return null;
}

/** Gleicht `url` dem Bild einer frischen Fläche gleicher Maße? Ein Fehler beim Vergleich zählt als „nicht leer“ (kein falscher Alarm). */
function isBlank(ports: ExportFreezePorts, url: string, width: number, height: number): boolean {
  try {
    const ref = ports.createEl("canvas") as HTMLCanvasElement;
    ref.width = width;
    ref.height = height;
    return ref.toDataURL("image/png") === url;
  } catch { return false; }
}

/** Friert den Baum unter `root` ein (Regeln im Kopf). Ändert den Baum. Wirft nicht. Linear in der Zahl der Knoten. */
export function freezeRenderedDom(root: ParentNode, ports: ExportFreezePorts, opts: ExportFreezeOptions = {}): ExportFreezeResult {
  const findings: ExportFreezeFinding[] = [];
  let canvases = 0;
  let removed = 0;
  let checkboxes = 0;

  for (const canvas of Array.from(root.querySelectorAll("canvas"))) {
    let url = "";
    let reason = "";
    try { url = (canvas).toDataURL("image/png"); } catch (e) { reason = errorMessage(e); }
    if (!url.startsWith("data:image/png;base64,") || url.length <= "data:image/png;base64,".length) {
      findings.push({ kind: "canvas-failed", reason: reason || "empty" });
      canvas.remove();
      continue;
    }
    const cw = (canvas).width;
    const ch = (canvas).height;
    if (isBlank(ports, url, cw, ch)) findings.push({ kind: "canvas-blank", width: cw, height: ch });
    const img = ports.createEl("img");
    img.setAttribute("src", url);
    img.setAttribute("width", String((canvas).width));
    img.setAttribute("height", String((canvas).height));
    for (const a of ["class", "style"]) { const v = canvas.getAttribute(a); if (v !== null) img.setAttribute(a, v); }
    img.setAttribute("alt", canvas.getAttribute("aria-label") ?? canvas.getAttribute("title") ?? "");
    canvas.replaceWith(img);
    canvases += 1;
  }

  const controls = [...FREEZE_CONTROL_SELECTORS, ...(opts.controlSelectors ?? [])].join(", ");
  for (const el of Array.from(root.querySelectorAll(controls))) {
    el.remove();
    removed += 1;
  }

  for (const cls of [...FREEZE_WORK_CLASSES, ...(opts.workClasses ?? [])]) {
    if (!/^[\w-]+$/.test(cls)) continue;   // nur einfache Klassennamen: sie gehen in einen Selektor
    for (const el of Array.from(root.querySelectorAll(`.${cls}`))) {
      el.classList.remove(cls);
      if ((el.getAttribute("class") ?? "").trim() === "") el.removeAttribute("class");
    }
  }

  for (const box of Array.from(root.querySelectorAll('input[type="checkbox"]'))) {
    const input = box as HTMLInputElement;
    if (input.checked) input.setAttribute("checked", ""); else input.removeAttribute("checked");
    if (!input.hasAttribute("disabled")) checkboxes += 1;
    input.setAttribute("disabled", "");
  }

  const embeds = liftEmbeds(root, ports);

  for (const el of Array.from(root.querySelectorAll("pre, .mermaid, .internal-embed, .markdown-embed, .is-loading, [class*='block-language-']"))) {
    const what = emptyBlockKind(el);
    if (what === null) continue;
    if ((el.textContent ?? "").trim() !== "") continue;
    if (what !== "placeholder" && el.querySelector(VISIBLE_CONTENT) !== null) continue;
    findings.push({ kind: "empty-block", what, hint: el.getAttribute("class") ?? "" });
  }
  return { canvases, removed, checkboxes, embeds, findings };
}
