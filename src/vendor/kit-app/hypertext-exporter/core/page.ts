// vendored from obsidian-kit@0.170.0, src/apps/hypertext-exporter/core/page.ts — do not hand-edit; re-vendor via tools/sync-kit.sh
// Seitenaufbau (Bauplan Task 10, Spec 10.2 und 12): setzt Navigation, Inhalt, Stile und Stempel zusammen.
// Das vollständige Dokument (Kopf, CSP mit der Prüfsumme genau des ausgegebenen `<style>`-Inhalts, Zeilenenden) baut das Kit (`buildScreenDocument`, Bestellung 9).
import { escapeHtmlAttr, escapeHtmlText } from '../../../kit/html-escape';
import { buildPageSearchControls, buildPageSearchScript, type PageSearchConfig } from '../../../kit/page-search';
import { buildScreenDocument, type HeadMeta } from '../../../kit/screen-document';
import { PAGE_TEXTS, type PageLang } from './page-texts';
import type { CreateElPort, ExportSet, SetGroup } from './types';

/** Ein Eintrag der Navigation; `children` führt die Untergruppen einer Obergruppe über mehrere Quellen (eine Ebene). */
export interface TocEntry { anchor: string; title: string; children?: TocEntry[] }

/**
 * Die Navigation: Einstieg, dann Gruppen und lose Notizen der obersten Ebene in der Reihenfolge der Seite; Notizen in Gruppen führt die Gruppe selbst.
 * Eine Gruppe mit `nav` (Obergruppe über mehrere Quellen) führt zusätzlich ihre Untergruppen, damit jede Quelle von oben erreichbar bleibt.
 */
export function buildToc(set: ExportSet, anchors: Map<string, string>, groupAnchors: Map<SetGroup, string>): TocEntry[] {
  const toc: TocEntry[] = [{ anchor: anchors.get(set.entry.path) ?? '', title: set.title }];
  for (const node of set.nodes) {
    if (!('children' in node)) {
      toc.push({ anchor: anchors.get(node.path) ?? '', title: node.title });
      continue;
    }
    const entry: TocEntry = { anchor: groupAnchors.get(node) ?? '', title: node.title };
    if (node.nav === true) {
      const children = node.children.flatMap((c): TocEntry[] => ('children' in c ? [{ anchor: groupAnchors.get(c) ?? '', title: c.title }] : []));
      if (children.length > 0) entry.children = children;
    }
    toc.push(entry);
  }
  return toc;
}

export interface PageInput {
  title: string;
  lang: PageLang;
  /** Einstieg, Gruppen und lose Notizen der obersten Ebene für die Navigation, in der Reihenfolge der Seite; `anchor` ist die Marke ohne `#`. */
  toc: TocEntry[];
  /** Der fertige Inhalt (Kinder werden in `<main id="inhalt">` übernommen); wird nur gelesen, nie verändert. */
  body: HTMLElement;
  /** Grundgestaltung und Thema, schon zu einem Text verbunden. */
  css: string;
  /** MathJax-Stile nach `filterMathCss`; "" wenn die Seite keine Formel trägt. */
  mathCss: string;
  /** `mathCss` trägt Schriften als `data:`; nur dann bekommt die CSP `font-src data:`. */
  embeddedFonts?: boolean;
  /** Paket-Form: Medien liegen als Dateien neben der Seite, die CSP erlaubt `'self'` neben `data:`. */
  relativeMedia?: boolean;
  /** Erzeuger des Behälters `div.ht-table` um eine lose Tabelle (Obsidians `createEl`, siehe `CreateElPort`). */
  ports: CreateElPort;
  /** `stampMeta(...)`: `<meta>`-Zeilen für den Kopf; eine leere Liste schreibt nichts. */
  stamp: HeadMeta[];
}

/**
 * Ids des Werkzeug-Blocks (Spec 10.4, 10.5). `werkzeug` und `suche` sind reservierte Marken (kein Notiz- oder Gruppenname bekommt sie).
 * Die übrigen tragen `werkzeug--`: ein doppelter Bindestrich kommt in keinem Slug vor, und eine Marke mit `--` entsteht nur als `<Notizmarke>--<Teil>`;
 * die Notizmarke `werkzeug` ist vergeben, also kann keine Überschrift, Fußnote oder Einbettung so heißen. (`werkzeug-leeren` als Notizname wäre möglich gewesen.)
 */
export const SEARCH_IDS = {
  tools: 'werkzeug',
  input: 'suche',
  clear: 'werkzeug--leeren',
  count: 'werkzeug--zahl',
  expandAll: 'werkzeug--auf',
  collapseAll: 'werkzeug--zu',
} as const;

/** Name der CSS-Hervorhebung; die Grundgestaltung setzt `::highlight(ht-treffer)`. */
export const HIGHLIGHT_NAME = 'ht-treffer';

/** Die Einheiten der Suche: Notizen und Abschnitte der Seite, gesucht und aufgeklappt wird unter `main#inhalt`. */
export function searchConfig(lang: PageLang): PageSearchConfig {
  const t = PAGE_TEXTS[lang].search;
  return {
    rootSelector: 'main#inhalt',
    unitSelector: 'details[data-ht-note], details[data-export-fold="section"]',
    ids: { ...SEARCH_IDS },
    texts: { countMany: t.countMany, countOne: t.countOne, countNone: t.countNone },
    highlightName: HIGHLIGHT_NAME,
  };
}

/** Das eine Skript der Seite (Kit `page-search`); die Prüfsumme steht in der CSP, der Schutzdurchgang nimmt genau diesen Text aus. */
export function pageScript(lang: PageLang): string {
  return buildPageSearchScript(searchConfig(lang));
}

function tools(lang: PageLang): string {
  const t = PAGE_TEXTS[lang].search;
  return buildPageSearchControls(searchConfig(lang), { search: t.label, clear: t.clear, expandAll: t.expandAll, collapseAll: t.collapseAll });
}

function navigation(input: PageInput): string {
  const texts = PAGE_TEXTS[input.lang];
  const link = (e: TocEntry): string => `<a href="#${escapeHtmlAttr(e.anchor)}">${escapeHtmlText(e.title)}</a>`;
  const items = input.toc.map((e) =>
    e.children === undefined ? `<li>${link(e)}</li>` : `<li>${link(e)}\n<ul>\n${e.children.map((c) => `<li>${link(c)}</li>`).join('\n')}\n</ul>\n</li>`,
  );
  return (
    `<nav aria-label="${escapeHtmlAttr(texts.tocHeading)}">\n` +
    `<a class="ht-skip" href="#inhalt">${escapeHtmlText(texts.skipLink)}</a>\n` +
    (items.length > 0 ? `<ul>\n${items.join('\n')}\n</ul>\n` : '') +
    '</nav>'
  );
}

/**
 * Der Inhalt als Text; jedes `<pre>` bekommt `tabindex="0"`, jede Tabelle ohne Behälter einen `div.ht-table[tabindex=0]` (waagerecht scrollbar und per Tastatur erreichbar,
 * wie die Übersicht der Gruppen). Gearbeitet wird an einer Kopie.
 */
function contentHtml(body: HTMLElement, ports: CreateElPort): string {
  const copy = body.cloneNode(true) as HTMLElement;
  for (const pre of Array.from(copy.querySelectorAll('pre'))) pre.setAttribute('tabindex', '0');
  for (const table of Array.from(copy.querySelectorAll('table'))) {
    if (table.parentElement?.classList.contains('ht-table') === true) continue;
    const box = ports.createDiv();
    box.className = 'ht-table';
    box.setAttribute('tabindex', '0');
    table.replaceWith(box);
    box.appendChild(table);
  }
  return copy.innerHTML;
}

/**
 * Das vollständige, eigenständige HTML-Dokument. Ein `<style>` (Grundgestaltung und Thema, dann MathJax-Stile), ein `<script>` (Suche und Aufklapp-Helfer des Kits, Prüfsumme in der CSP), nur `\n`;
 * gleiche Eingabe ergibt gleiche Bytes. Der Werkzeug-Block steht vor der Navigation, außerhalb von `main` (`contain: paint` beschneidet ihn so nicht) und ist `hidden`, bis das Skript ihn zeigt.
 *
 * Der Stempel steht im Kopf zwischen `<title>` und `<style>` (`headMeta` des Kits); die Prüfsumme der CSP deckt nur den Inhalt zwischen `<style>` und `</style>`.
 *
 * Das Skript ist fest (nur `lang` ändert die Texte) und enthält weder `</script` noch `<!--`; der Fehlerzweig des Kits ist deshalb ein Programmfehler und wirft.
 */
export function buildPage(input: PageInput): string {
  const css = input.mathCss === '' ? input.css : `${input.css}\n${input.mathCss}`;
  const bodyHtml = `${tools(input.lang)}${navigation(input)}\n<main id="inhalt">\n${contentHtml(input.body, input.ports)}\n</main>`;
  const result = buildScreenDocument({ title: input.title, lang: input.lang, css, script: pageScript(input.lang), bodyHtml, headMeta: input.stamp, ...(input.embeddedFonts === true ? { fonts: 'data' as const } : {}), ...(input.relativeMedia === true ? { media: 'relative' as const } : {}) });
  if (!result.ok) throw new Error(`buildPage: Kit-Dokument abgelehnt (${result.error})`);
  return result.html;
}
