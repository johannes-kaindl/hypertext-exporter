// vendored from obsidian-kit@0.170.0, src/apps/hypertext-exporter/core/theme-findings.ts — do not hand-edit; re-vendor via tools/sync-kit.sh
// Was ein Theme nicht liefern konnte, als Befunde (Code `theme.problem`). Die Sätze sind die der Kit-Meldungen (`../strings.ts` setzt sie aus ihnen zusammen), in der Sprache,
// in der die Befunde gezeigt werden; deshalb tragen die Befunde nur Werte.
import { capText } from '../../../kit/text-clip';
import type { ExportThemeProblem } from '../../../kit-obsidian/theme-export';
import { CODES } from './finding-codes';
import type { Finding } from './types';

/** So viele Befunde zum eigenen CSS und zu einer Theme-Datei stehen je in der Liste. */
const MAX_CSS_FINDINGS = 3;
const MAX_TARGET = 80;

export function themeFindings(problems: readonly ExportThemeProblem[]): Finding[] {
  const of = (variant: string | undefined, args: Array<string | number>): Finding => ({ severity: 'warning', code: CODES.themeProblem, ...(variant === undefined ? {} : { variant }), args });
  return problems.flatMap((p): Finding[] => {
    if (p.kind === 'unknown') return [of(undefined, [p.value, p.fallback])];
    if (p.kind === 'no-colors') return [of(p.variants.length > 1 ? 'no-colors' : p.variants[0] === 'dark' ? 'no-dark' : 'no-light', [p.label])];
    if (p.kind === 'failed') return [p.reason === '' ? of('failed', [p.label]) : of('failed-reason', [p.label, p.reason])];
    // Eine Theme-Datei nennt zusätzlich ihren Namen, als drittes Argument: die Sätze zur Stelle zählen Zeile und Ziel in beiden Fällen gleich.
    const file = p.kind === 'theme-file';
    return p.findings.slice(0, MAX_CSS_FINDINGS).map((f) => {
      const variant = f.kind === 'import' ? (file ? 'file-import' : 'css-import') : f.kind === 'obscured' ? (file ? 'file-obscured' : 'css-obscured')
        : f.kind === 'too-deep' ? (file ? 'file-too-deep' : 'css-too-deep') : (file ? 'file-loads' : 'css-loads');
      return of(variant, [f.line, capText(f.target, MAX_TARGET), ...(file ? [p.label] : [])]);
    });
  });
}
