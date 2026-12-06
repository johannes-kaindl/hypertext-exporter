// vendored from obsidian-kit@0.135.0, src/apps/hypertext-exporter/obsidian/settings.ts — do not hand-edit; re-vendor via tools/sync-kit.sh
// Einstellungen (Bauplan Task 13, Welle 43 Runde 2): nur, was nicht in die Bauanleitung gehört und die Seite nicht ändert (Spec 11).
// Die Seite kommt aus der Kit-Übersicht (`settingsOverviewDefinitions`): Ablage (Ausgabeziel und eigener Ordner, Kit-Zeilen) und Darstellung (Themen-Ordner). Es gibt keine Fachbereiche, die Bauanleitung steht in der Notiz.
//
// **Ziel gespeichert unter dem alten oder dem neuen Namen:** `destination` trägt das Ziel des Kits (`besideNote`, `attachmentFolder`, `customFolder`, `share`); frühere Fassungen speicherten `beside-entry` und `folder`
// (der Ordner stand und steht in `destinationFolder`). Beim Laden bleibt der alte Wert, wie er ist: gelesen wird er über `readOutputTarget` (`normalizeOutputDestination`), umgeschrieben wird erst bei einer neuen Wahl.
import { PluginSettingTab, type App, type Plugin, type SettingDefinitionItem, type SettingDefinitionRender } from "obsidian";
import { getLang, t } from "../../../kit/i18n";
import { check, nonEmptyString, validateSettings } from "../../../kit/settings_schema";
import { FolderSuggest } from "../../../kit-obsidian/folder-suggest";
import { outputDestinationSettingDefinitions } from "../../../kit-obsidian/output-destination-setting";
import { readSharedSetting } from "../../../kit-obsidian/shared-settings";
import { installSettingsOverviewRefresh, settingsOverviewDefinitions, type SettingsArea } from "../../../kit-obsidian/settings-overview";
import { refreshSettingsTab } from "../../../kit-obsidian/settings_walker";
import { resolveThemeSettingStrings } from "../../../kit-obsidian/theme-settings";
import { normalizeOutputDestination, OUTPUT_DESTINATIONS, type OutputDestination } from "../../../kit/output-target";

/** Was gespeichert sein darf: das Ziel des Kits und die zwei alten Namen dieses Plugins (nur gelesen, nie neu geschrieben). */
export type Destination = OutputDestination | "beside-entry" | "folder";

export interface HtSettings {
  themesFolder: string;
  destination: Destination;
  destinationFolder: string;
}

/** Die vier Ziele, die die Zeile anbietet (die des Kits). */
export const DESTINATIONS: readonly OutputDestination[] = OUTPUT_DESTINATIONS;

export const DEFAULT_SETTINGS: HtSettings = {
  themesFolder: "hypertext-themes",
  destination: "besideNote",
  destinationFolder: "exports",
};

/** Gespeicherte Daten (`loadData()`) auf geprüfte Einstellungen: geschlossene Welt, Altfelder (etwa `writeFindingsNote`) fallen weg, ein ungültiger Wert wird zum Standard. Ein altes Ziel (`beside-entry`, `folder`) bleibt stehen. */
export function loadSettings(raw: unknown): HtSettings {
  return validateSettings(DEFAULT_SETTINGS, raw, {
    destination: check<Destination>((v) => normalizeOutputDestination(v) !== null),
    themesFolder: nonEmptyString({ trim: true }),
    destinationFolder: nonEmptyString({ trim: true }),
  });
}

interface SettingsHost {
  settings: HtSettings;
  saveSettings(): Promise<void>;
}

export class HtSettingTab extends PluginSettingTab {
  constructor(app: App, plugin: Plugin, private host: SettingsHost) {
    super(app, plugin);
    installSettingsOverviewRefresh(this, () => this.areas());
  }

  private get lang(): "en" | "de" { return getLang() === "de" ? "de" : "en"; }

  /** Ein Wert aus den Zeilen: dieselbe Prüfung wie beim Laden, ein Müllwert fällt auf den Standard; danach wird gespeichert. */
  private async store(key: keyof HtSettings, value: string): Promise<void> {
    Object.assign(this.host.settings, loadSettings({ ...this.host.settings, [key]: value }));
    await this.host.saveSettings();
  }

  /** Ausgabeziel und eigener Ordner: die zwei Zeilen des Kits (alle vier Ziele; der gemeinsame Wert des Settings Assistant geht vor). */
  private storageRows(): SettingDefinitionRender[] {
    const s = this.host.settings;
    return outputDestinationSettingDefinitions({
      app: this.app, lang: this.lang, fallback: "besideNote",
      desc: t("settings.destination.desc"),
      destination: { value: () => s.destination, onChange: (value) => this.store("destination", value) },
      folder: { value: () => s.destinationFolder, onChange: (value) => this.store("destinationFolder", value) },
      refresh: () => { refreshSettingsTab(this); },
    });
  }

  /** Themen-Ordner: der gemeinsame Wert vor dem eigenen (`readSharedSetting`, wie die Theme-Zeilen des Kits), die eigene Vorgabe bleibt. Die Theme-Zeilen des Kits (`themeSettingDefinitions`) passen hier nicht:
   *  sie bieten eine Theme-Auswahl, und die Bauanleitung kennt noch kein anderes Thema als `default` (`notYet('theme')`). Die Beschreibung sagt es. */
  private themesFolderRow(): SettingDefinitionRender {
    const kit = resolveThemeSettingStrings({ lang: this.lang });
    return {
      name: t("settings.themesFolder.name"), desc: t("settings.themesFolder.desc"),
      render: (setting) => {
        const shared = readSharedSetting(this.app, "themesFolder", this.host.settings.themesFolder);
        setting.setName(t("settings.themesFolder.name")).setDesc(shared.shared ? kit.folderShared : t("settings.themesFolder.desc"));
        setting.addText((text) => {
          text.setValue(shared.shared ? shared.value : this.host.settings.themesFolder);
          text.inputEl.setAttribute("aria-label", t("settings.themesFolder.name"));
          if (shared.shared) { text.setDisabled(true); return; }
          text.onChange((value) => { void this.store("themesFolder", value); });
          new FolderSuggest(this.app, text.inputEl);
        });
      },
    };
  }

  private areas(): SettingsArea[] {
    return [
      { kind: "storage", items: this.storageRows() },
      { kind: "appearance", items: [this.themesFolderRow()] },
    ];
  }

  // Deklarativ: trägt Darstellung und Suchindex; der Host zeichnet aus dieser Liste (Floor 1.15.1, kein display()). Hilfe-Zeile und Bereiche kommen aus der Kit-Übersicht.
  getSettingDefinitions(): SettingDefinitionItem[] {
    return settingsOverviewDefinitions({ help: { repo: "hypertext-exporter" }, areas: this.areas(), lang: this.lang });
  }
}
