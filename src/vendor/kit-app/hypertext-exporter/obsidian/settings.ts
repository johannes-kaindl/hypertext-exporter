// vendored from obsidian-kit@0.144.0, src/apps/hypertext-exporter/obsidian/settings.ts — do not hand-edit; re-vendor via tools/sync-kit.sh
// Einstellungen (Bauplan Task 13, Welle 43 Runde 2): nur, was nicht in die Bauanleitung gehört und die Seite nicht ändert (Spec 11).
// Die Seite kommt aus der Kit-Übersicht (`settingsOverviewDefinitions`): Ablage (Ausgabeziel und eigener Ordner, Kit-Zeilen) und Darstellung (Theme, Themen-Ordner, eigenes CSS: die Theme-Zeilen des Kits, wie in den anderen Export-Plugins).
// Es gibt keine Fachbereiche, die Bauanleitung steht in der Notiz. Das Thema steht im Stempel der Seite.
//
// **Ziel gespeichert unter dem alten oder dem neuen Namen:** `destination` trägt das Ziel des Kits (`besideNote`, `attachmentFolder`, `customFolder`, `share`); frühere Fassungen speicherten `beside-entry` und `folder`
// (der Ordner stand und steht in `destinationFolder`). Beim Laden bleibt der alte Wert, wie er ist: gelesen wird er über `readOutputTarget` (`normalizeOutputDestination`), umgeschrieben wird erst bei einer neuen Wahl.
import { PluginSettingTab, type App, type Plugin, type SettingDefinitionItem, type SettingDefinitionRender } from "obsidian";
import { getLang, t } from "../../../kit/i18n";
import { check, nonEmptyString, validateSettings } from "../../../kit/settings_schema";
import { outputDestinationSettingDefinitions } from "../../../kit-obsidian/output-destination-setting";
import { installSettingsOverviewRefresh, settingsOverviewDefinitions, type SettingsArea } from "../../../kit-obsidian/settings-overview";
import { refreshSettingsTab } from "../../../kit-obsidian/settings_walker";
import { exportThemeSettingStrings } from "../../../kit-obsidian/theme-export";
import { themeSettingDefinitions } from "../../../kit-obsidian/theme-settings";
import type { ThemeSourceStore } from "../../../kit-obsidian/theme-source-store";
import { normalizeOutputDestination, OUTPUT_DESTINATIONS, type OutputDestination } from "../../../kit/output-target";
import { WEBPAGE_THEME_FRONTMATTER } from "./theme";

/** Was gespeichert sein darf: das Ziel des Kits und die zwei alten Namen dieses Plugins (nur gelesen, nie neu geschrieben). */
export type Destination = OutputDestination | "beside-entry" | "folder";

export interface HtSettings {
  /** Thema der Seite (Schlüssel der Theme-Quelle); leer = Standard-Thema. Bauanleitung und Notiz gehen vor. */
  theme: string;
  /** Vault-Ordner mit eigenen Themen (.css); der gemeinsame Wert des Settings Assistant geht vor. Die Vorgabe stammt aus der ersten Fassung und bleibt. */
  themesFolder: string;
  /** CSS hinter dem Thema. */
  customCss: string;
  destination: Destination;
  destinationFolder: string;
}

/** Die vier Ziele, die die Zeile anbietet (die des Kits). */
export const DESTINATIONS: readonly OutputDestination[] = OUTPUT_DESTINATIONS;

export const DEFAULT_SETTINGS: HtSettings = {
  theme: "",
  themesFolder: "hypertext-themes",
  customCss: "",
  destination: "besideNote",
  destinationFolder: "exports",
};

/** Gespeicherte Daten (`loadData()`) auf geprüfte Einstellungen: geschlossene Welt, Altfelder (etwa `writeFindingsNote`) fallen weg, ein ungültiger Wert wird zum Standard. Ein altes Ziel (`beside-entry`, `folder`) bleibt stehen. */
export function loadSettings(raw: unknown): HtSettings {
  return validateSettings(DEFAULT_SETTINGS, raw, {
    destination: check<Destination>((v) => normalizeOutputDestination(v) !== null),
    destinationFolder: nonEmptyString({ trim: true }),
  });
}

interface SettingsHost {
  settings: HtSettings;
  saveSettings(): Promise<void>;
}

export class HtSettingTab extends PluginSettingTab {
  constructor(app: App, plugin: Plugin, private host: SettingsHost, private themes: ThemeSourceStore) {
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

  /** Theme, Themen-Ordner und eigenes CSS: die Zeilen des Kits, dieselben in jedem Export-Plugin. */
  private themeRows(): SettingDefinitionItem[] {
    const field = (key: "theme" | "themesFolder" | "customCss") => ({
      value: () => this.host.settings[key],
      onChange: (value: string) => this.store(key, key === "customCss" ? value : value.trim()),
    });
    return themeSettingDefinitions({
      app: this.app, store: this.themes, ownKey: WEBPAGE_THEME_FRONTMATTER,
      theme: field("theme"), folder: field("themesFolder"), customCss: field("customCss"),
      strings: exportThemeSettingStrings(this.lang),
    });
  }

  private areas(): SettingsArea[] {
    return [
      { kind: "storage", items: this.storageRows() },
      { kind: "appearance", items: this.themeRows() },
    ];
  }

  // Deklarativ: trägt Darstellung und Suchindex; der Host zeichnet aus dieser Liste (Floor 1.15.1, kein display()). Hilfe-Zeile und Bereiche kommen aus der Kit-Übersicht.
  getSettingDefinitions(): SettingDefinitionItem[] {
    return settingsOverviewDefinitions({ help: { repo: "hypertext-exporter" }, areas: this.areas(), lang: this.lang });
  }
}
