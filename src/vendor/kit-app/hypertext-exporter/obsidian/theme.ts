// vendored from obsidian-kit@0.171.0, src/apps/hypertext-exporter/obsidian/theme.ts — do not hand-edit; re-vendor via tools/sync-kit.sh
// Die Theme-Quelle der Seite (Runde C): eingebaut ist das Standard-Thema, dazu der Themen-Ordner und die Obsidian-Themes. Es wählt die Bauanleitung (`theme`), sonst die
// Eigenschaft `webpage-theme` der Einstiegsnotiz, sonst `theme`, sonst die Einstellung. Gelesen wird nur beim Export und in den Einstellungen, nie beim Start.
import type { App } from 'obsidian';
import { readExportTheme, type ExportTheme } from '../../../kit-obsidian/theme-export';
import { ThemeSourceStore } from '../../../kit-obsidian/theme-source-store';
import { t } from '../../../kit/i18n';
import { readThemeDirectives } from '../../../kit/theme-registry';
import { DEFAULT_THEME_KEY } from '../core/default-theme';
import { hasPageColors } from '../core/page-theme';
import type { HtSettings } from './settings';

export const WEBPAGE_THEME_FRONTMATTER = 'webpage-theme';

export function webpageThemeStore(app: App, settings: () => HtSettings): ThemeSourceStore {
  return new ThemeSourceStore({
    app,
    builtins: [{ key: DEFAULT_THEME_KEY, label: t('export.theme.default') }],
    defaultKey: DEFAULT_THEME_KEY,
    folder: () => settings().themesFolder,
    customCss: () => settings().customCss,
    labelPrefix: 'ht',
  });
}

/** Das Theme eines Exports; `frontmatter` ist das der Einstiegsnotiz, `recipeTheme` der Schlüssel der Bauanleitung ("" ohne). `internal`: die Theme-Datei sagt
 *  `ht-sharing: internal` (Spec 10.13, ihre eingebetteten Schriften sind nicht für außen). */
export async function readWebpageTheme(app: App, settings: HtSettings, frontmatter: Record<string, unknown>, recipeTheme: string): Promise<ExportTheme & { internal: boolean }> {
  const note = recipeTheme === '' ? frontmatter : { ...frontmatter, [WEBPAGE_THEME_FRONTMATTER]: recipeTheme };
  const store = webpageThemeStore(app, () => settings);
  // Eine Theme-Datei, die die Tokens der Seite selbst setzt, braucht Obsidians Variablen nicht: dann fehlt nichts (`hasPageColors`).
  const theme = await readExportTheme(store, { frontmatter: note, ownKey: WEBPAGE_THEME_FRONTMATTER, setting: settings.theme }, { hasColors: hasPageColors });
  const choice = store.get(theme.key);
  const internal = choice?.kind === 'folder' && readThemeDirectives(choice.css, 'ht').some((d) => d.name === 'sharing' && d.value === 'internal');
  return { ...theme, internal };
}
