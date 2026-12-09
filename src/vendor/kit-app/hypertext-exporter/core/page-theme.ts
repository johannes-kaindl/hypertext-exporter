// vendored from obsidian-kit@0.138.0, src/apps/hypertext-exporter/core/page-theme.ts — do not hand-edit; re-vendor via tools/sync-kit.sh
// Die Werte eines Themes auf die Tokens der Seite (Theme-Quelle, Runde C): nie rohes Theme-CSS, nur ausgewertete Werte (`mapThemeValues` lässt nur sichere durch).
// Das Standard-Thema bleibt ganz stehen, dahinter kommen Schriften und Maße, dann die Farben je Modus in einem eigenen `@media`-Block: Wo ein Theme in einem Modus nichts
// sagt, gilt dort der Standard, und was nur die helle Seite setzt, leckt nicht in die dunkle. Zum Schluss das eigene CSS der Einstellung.
// Eine Theme-Datei darf die Tokens (`--ht-*`) auch direkt setzen; sie gehen vor die Variablen von Obsidian (Entscheidung E5).
// Ohne Werte und ohne eigenes CSS ist das Ergebnis byte-gleich mit dem Standard-Thema.
import { mapThemeValues, type ThemeMapping, type ThemeValues, type ThemeVariant } from '../../../kit/theme-roles';
import { withGenericFamily } from '../../../kit/font-fallback';
import { PAGE_THEME_STYLE } from './default-theme';

const COLOR_TOKENS: ThemeMapping = {
  '--ht-ground': ['--ht-ground', 'background'],
  '--ht-surface': ['--ht-surface', 'surface'],
  '--ht-text': ['--ht-text', 'text'],
  '--ht-text-dim': ['--ht-text-dim', 'textMuted'],
  '--ht-border': ['--ht-border', 'border'],
  '--ht-accent': ['--ht-accent', 'accentText', 'accent'],
  '--ht-on-accent': '--ht-on-accent',
  '--ht-focus': ['--ht-focus', 'accentText', 'accent'],
  '--ht-highlight': ['--ht-highlight', '--text-highlight-bg'],
  '--ht-signal-info': ['--ht-signal-info', 'info'],
  '--ht-signal-ok': ['--ht-signal-ok', 'good'],
  '--ht-signal-warn': ['--ht-signal-warn', 'warning'],
  '--ht-signal-error': ['--ht-signal-error', 'error'],
  '--ht-cat-1': ['--ht-cat-1', '--color-blue'],
  '--ht-cat-2': ['--ht-cat-2', '--color-orange'],
  '--ht-cat-3': ['--ht-cat-3', '--color-green'],
  '--ht-cat-4': ['--ht-cat-4', '--color-purple'],
  '--ht-cat-5': ['--ht-cat-5', '--color-pink'],
  '--ht-cat-6': ['--ht-cat-6', 'textMuted'],
};

// Eine Theme-Datei schreibt Schriften in der Theme-Form (`--font-text-theme`); `--font-text` gibt es dort nicht.
const SHAPE_TOKENS: ThemeMapping = {
  '--ht-font-display': ['--ht-font-display', 'fontText', '--font-text-theme'],
  '--ht-font-body': ['--ht-font-body', 'fontText', '--font-text-theme'],
  '--ht-font-mono': ['--ht-font-mono', 'fontMonospace', '--font-monospace-theme'],
  '--ht-size-base': '--ht-size-base',
  '--ht-leading': '--ht-leading',
  '--ht-size-h1': '--ht-size-h1',
  '--ht-size-h2': '--ht-size-h2',
  '--ht-size-h3': '--ht-size-h3',
  '--ht-size-h4': '--ht-size-h4',
  '--ht-space': '--ht-space',
  '--ht-radius': '--ht-radius',
  '--ht-measure': '--ht-measure',
};

/** Die Farb-Tokens eines Modus; leer, wenn das Theme dort nicht Grund **und** Text liefert (allein angewandt ergäbe eines davon dunklen Text auf dunklem Grund). */
function colorsOf(values: ThemeValues, variant: ThemeVariant): Map<string, string> {
  const out = new Map(mapThemeValues(values, COLOR_TOKENS, variant).entries);
  const ground = out.get('--ht-ground');
  if (ground === undefined || !out.has('--ht-text')) return new Map();
  // Die Schrift auf der Akzentfläche: der Grund des Themes. Er steht zum Akzent im selben Kontrast wie ein Link zum Grund.
  if (out.has('--ht-accent') && !out.has('--ht-on-accent')) out.set('--ht-on-accent', ground);
  return out;
}

/** Liefert das Theme in diesem Modus Farben für die Seite? Entscheidet, ob die Meldung „keine brauchbaren Farben“ gilt (eine Datei mit `--ht-*` liefert sie). */
export function hasPageColors(values: ThemeValues, variant: ThemeVariant): boolean {
  return colorsOf(values, variant).size > 0;
}

function shapesOf(values: ThemeValues): Map<string, string> {
  const out = new Map<string, string>();
  for (const variant of ['light', 'dark'] as const) {
    for (const [token, value] of mapThemeValues(values, SHAPE_TOKENS, variant).entries) {
      if (out.has(token)) continue;
      if (token.startsWith('--ht-font-')) out.set(token, withGenericFamily(value, token === '--ht-font-mono' ? 'monospace' : 'sans-serif'));
      else out.set(token, value);
    }
  }
  return out;
}

const root = (tokens: Map<string, string>, indent: string): string =>
  `${indent}:root {\n${Array.from(tokens, ([token, value]) => `${indent}  ${token}: ${value};`).join('\n')}\n${indent}}`;

const scheme = (name: ThemeVariant, tokens: Map<string, string>): string => (tokens.size === 0 ? '' : `@media (prefers-color-scheme: ${name}) {\n${root(tokens, '  ')}\n}`);

/** `values`: die Werte des Themes (`null`: Standard-Thema); `custom`: das geprüfte eigene CSS (`readExportTheme`), "" ohne. */
export function themedPageCss(values: ThemeValues | null, custom: string): string {
  const parts: string[] = [];
  if (values !== null) {
    const shapes = shapesOf(values);
    if (shapes.size > 0) parts.push(root(shapes, ''));
    parts.push(scheme('light', colorsOf(values, 'light')), scheme('dark', colorsOf(values, 'dark')));
  }
  if (custom.trim() !== '') parts.push(custom);
  const added = parts.filter((p) => p !== '');
  return added.length === 0 ? PAGE_THEME_STYLE : `${PAGE_THEME_STYLE}\n${added.join('\n')}\n`;
}
