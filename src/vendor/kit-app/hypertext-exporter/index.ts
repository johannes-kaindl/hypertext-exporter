// vendored from obsidian-kit@0.171.0, src/apps/hypertext-exporter/index.ts — do not hand-edit; re-vendor via tools/sync-kit.sh
/** Hypertext Exporter als App im Kit (Welle 42): ein Ordner (oder eine Notiz) Markdown-Notizen mit Frontmatter wird deterministisch zu einer eigenständigen, aufklappbaren HTML-Seite.
 *  Das Plugin im Repo trägt nur Manifest, `main.ts` (Klasse `extends Plugin`, ruft `mountHypertextExporter`), `styles.css` (Kopie von `HYPERTEXT_EXPORTER_CSS` aus `./css`) und Doku.
 *  Kein Export über das Haupt-Barrel; vendort wird `src/apps/hypertext-exporter/` nach `src/vendor/kit-app/hypertext-exporter/`. */
import type { Plugin } from "obsidian";
import { initPluginLanguage } from "../../kit-obsidian/plugin-language";
import { HypertextExporterApp } from "./obsidian/app";
import type { ResultFinding } from "./core/result-file";
import type { ExportActions } from "./obsidian/actions";
import type { ExportApi } from "./obsidian/pipeline";
import type { HtHubView } from "./obsidian/hub-view";
import type { HtSettings } from "./obsidian/settings";
import { HYPERTEXT_EXPORTER_STRINGS_DE, HYPERTEXT_EXPORTER_STRINGS_EN } from "./strings";
import { watchExternalSettings } from "../../kit-obsidian/external-settings";

/** Was `mountHypertextExporter` am Plugin-Objekt bereitstellt (die Naht für Kommandozeile, GUI-Smoke, Messtreiber und Tests). */
export interface HypertextExporterSeam {
  settings: HtSettings;
  readonly actions: ExportActions | null;
  readonly api: ExportApi | null;
  saveSettings(): Promise<void>;
  showExport(folder: string | null): Promise<void>;
  showFindings(findings: ResultFinding[]): Promise<void>;
  openView(): Promise<HtHubView | null>;
}

/** Registriert Texte, Einstellungen, Ansicht, Befehle, Ribbon, Einstellungs-Tab und die Befehle am Obsidian-CLI. Aufrufort: `onload`. */
export async function mountHypertextExporter(plugin: Plugin): Promise<HypertextExporterApp> {
  // Die Sprache vor jedem sichtbaren Text: Obsidian liest Befehlsnamen nur beim Registrieren.
  initPluginLanguage({ strings: { en: HYPERTEXT_EXPORTER_STRINGS_EN, de: HYPERTEXT_EXPORTER_STRINGS_DE } });
  const app = new HypertextExporterApp(plugin);
  Object.defineProperties(plugin, {
    settings: { get: () => app.settings, set: (v: HtSettings) => { app.settings = v; }, configurable: true },
    actions: { get: () => app.actions, configurable: true },
    api: { get: () => app.api, configurable: true },
    saveSettings: { value: () => app.saveSettings(), configurable: true },
    showExport: { value: (folder: string | null) => app.showExport(folder), configurable: true },
    showFindings: { value: (findings: ResultFinding[]) => app.showFindings(findings), configurable: true },
    openView: { value: () => app.openView(), configurable: true },
  });
  // Vor dem ersten loadData: Sync vom anderen Gerät neu einlesen (Kit `external-settings`).
  const external = watchExternalSettings(plugin, () => app.settings, (data) => { app.reloadSettings(data); });
  await external.start(() => app.load());
  return app;
}

export { HypertextExporterApp } from "./obsidian/app";
export { VIEW_TYPE_HT_HUB } from "./obsidian/hub-view";
export { DEFAULT_SETTINGS, type HtSettings, type Destination } from "./obsidian/settings";
export type { ExportActions } from "./obsidian/actions";
export type { ExportApi } from "./obsidian/pipeline";
export type { ResultFinding } from "./core/result-file";
export { HYPERTEXT_EXPORTER_STRINGS_EN, HYPERTEXT_EXPORTER_STRINGS_DE } from "./strings";
