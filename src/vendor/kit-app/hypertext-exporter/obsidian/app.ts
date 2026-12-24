// vendored from obsidian-kit@0.164.9, src/apps/hypertext-exporter/obsidian/app.ts — do not hand-edit; re-vendor via tools/sync-kit.sh
/** Die Plugin-Klasse als App (Welle 42, aus hypertext-exporter@0.2.0 `src/main.ts` gehoben): Einstellungen, Ansicht, Befehle, Ribbon, Befehle am Obsidian-CLI. Erfüllt die Hosts von Ablauf, Aktionen und CLI. */
import { createRunSlot } from "../../../kit/run-slot";
import type { App, Plugin, PluginManifest, WorkspaceLeaf } from "obsidian";
import { getLang, t } from "../../../kit/i18n";
import { registerCliActions } from "../../../kit-obsidian/cli-actions";
import { readObsidianLanguage } from "../../../kit-obsidian/plugin-language";
import { watchOutputTarget } from "../../../kit-obsidian/output-destination-setting";
import { refreshSettingsTab } from "../../../kit-obsidian/settings_walker";
import { watchSharedSetting } from "../../../kit-obsidian/shared-settings";
import { addOpenSidebarCommand, openSidebarView } from "../../../kit-obsidian/sidebar-view";
import type { ResultFinding } from "../core/result-file";
import type { ExportActions } from "./actions";
import { cliState, hypertextCliActions } from "./cli";
import { registerExportCommands } from "./commands";
import { createExportActions } from "./export-actions";
import { HtHubView, VIEW_TYPE_HT_HUB, type HubHost } from "./hub-view";
import { insertRecipeCheck } from "./insert-recipe";
import { exportApi, type ExportApi } from "./pipeline";
import { DEFAULT_SETTINGS, HtSettingTab, loadSettings, type HtSettings } from "./settings";
import { webpageThemeStore } from "./theme";

export class HypertextExporterApp {
  settings: HtSettings = { ...DEFAULT_SETTINGS };
  /** Der Ablauf hinter Ansicht, Befehlen und Dateimenü; `null` nur, solange die App nicht geladen ist (dann ist der Export-Knopf aus und die Befehle zeigen eine Notice). */
  actions: ExportActions | null = null;
  /** Öffentliche Schnittstelle für die Kommandozeile (`obsidian eval code="await app.plugins.plugins['hypertext-exporter'].api.exportAndWait('<pfad>')"`) und andere Plugins. */
  api: ExportApi | null = null;
  /** Ein Export zur Zeit, über Ansicht, Befehle, Dateimenü und CLI. */
  readonly exporting = createRunSlot();

  private settingTab: HtSettingTab | null = null;

  constructor(readonly plugin: Plugin) {}

  get app(): App {
    return this.plugin.app;
  }

  get manifest(): PluginManifest {
    return this.plugin.manifest;
  }

  /** Lädt die Einstellungen und meldet alles bei Obsidian an. Texte und Sprache stehen vorher (`mountHypertextExporter`). */
  async load(): Promise<void> {
    const plugin = this.plugin;
    this.settings = loadSettings(await plugin.loadData());
    this.actions = createExportActions(this);
    this.api = exportApi(this);

    const host: HubHost = { settings: () => this.settings, actions: () => this.actions };
    plugin.registerView(VIEW_TYPE_HT_HUB, (leaf: WorkspaceLeaf) => new HtHubView(leaf, host));
    plugin.addRibbonIcon("globe", t("cmd.openView"), () => { void this.openView(); });
    addOpenSidebarCommand(plugin, { id: "open-view", lang: getLang(), open: () => { void this.openView(); } });
    registerExportCommands(plugin, { actions: () => this.actions, showExport: (folder) => this.showExport(folder) });
    plugin.addCommand({ id: "insert-recipe", name: t("cmd.insertRecipe"), checkCallback: insertRecipeCheck(this.app, () => readObsidianLanguage() ?? "en") });
    // Die Theme-Liste der Einstellungsseite; gelesen wird sie beim Zeichnen der Seite und bei jedem Export, nie beim Start.
    const tab = new HtSettingTab(this.app, plugin, this, webpageThemeStore(this.app, () => this.settings));
    plugin.addSettingTab(tab);
    this.settingTab = tab;
    // Ausgabeziel und Themen-Ordner können beim Settings Assistant wechseln, während die Seite offen ist: Zeilen und Ansicht zeigen den Wert, der gilt.
    const followShared = (): void => { refreshSettingsTab(tab); this.refreshViews(); };
    watchOutputTarget(this.app, plugin, followShared);
    watchSharedSetting(this.app, plugin, "themesFolder", () => { refreshSettingsTab(tab); });
    // Die Befehle am Obsidian-CLI (`hypertext-exporter:status` und die Aktionen aus `./cli`); ohne die Schnittstelle passiert nichts.
    registerCliActions(plugin, hypertextCliActions(this), { state: () => cliState(this) });
  }

  /** data.json kam von außen (Sync): derselbe Prüfweg wie beim Start, ohne zu speichern. */
  reloadSettings(data: Record<string, unknown>): void {
    this.settings = loadSettings(data);
    if (this.settingTab) refreshSettingsTab(this.settingTab);
    this.refreshViews();
  }

  async saveSettings(): Promise<void> {
    await this.plugin.saveData(this.settings);
    this.refreshViews();
  }

  private refreshViews(): void {
    for (const leaf of this.app.workspace.getLeavesOfType(VIEW_TYPE_HT_HUB)) {
      if (leaf.view instanceof HtHubView) leaf.view.refresh();
    }
  }

  /** Öffnet die Ansicht auf dem Panel „Export“ (Befehl `export-folder`, Dateimenü); `folder` setzt den Quellordner. */
  async showExport(folder: string | null): Promise<void> {
    const view = await this.openView();
    view?.showExport(folder);
  }

  /** Zeigt die Befunde eines Laufs im Panel „Befunde“ (öffnet die Ansicht, auch bei einer leeren Liste, damit der Leerzustand den alten Lauf ersetzt). */
  async showFindings(findings: ResultFinding[]): Promise<void> {
    const view = await this.openView();
    view?.showFindings(findings);
  }

  /** Führt nach einem Lauf am CLI das Panel „Befunde“ einer offenen Ansicht nach; öffnet nichts und wechselt den Tab nicht. */
  updateFindings(findings: ResultFinding[]): void {
    for (const leaf of this.app.workspace.getLeavesOfType(VIEW_TYPE_HT_HUB)) {
      if (leaf.view instanceof HtHubView) leaf.view.updateFindings(findings);
    }
  }

  /** Öffnet die Ansicht (eine einzige, UI-STANDARD §1) und gibt sie zurück. */
  async openView(): Promise<HtHubView | null> {
    const leaf = await openSidebarView(this.app.workspace, VIEW_TYPE_HT_HUB);
    return leaf?.view instanceof HtHubView ? leaf.view : null;
  }
}
