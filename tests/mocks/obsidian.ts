// tests/mocks/obsidian.ts
// Test-only node stand-in for the "obsidian" module, activated via the vitest
// resolve.alias. Minimal on purpose: grows with the tests that need more.
// NEVER import this from src/.

/** Was ein Plugin im Test an Obsidian registriert hat. */
export interface Registered {
  views: string[];
  commands: Array<{ id: string; name: string }>;
  ribbons: string[];
  settingTabs: unknown[];
}

export class Plugin {
  app: unknown;
  manifest: unknown;
  constructor(app: unknown = {}, manifest: unknown = {}) { this.app = app; this.manifest = manifest; }
  registered: Registered = { views: [], commands: [], ribbons: [], settingTabs: [] };
  private data: unknown = null;
  loadData(): Promise<unknown> { return Promise.resolve(this.data); }
  saveData(data: unknown): Promise<void> { this.data = data; return Promise.resolve(); }
  registerView(type: string): void { this.registered.views.push(type); }
  registerEvent(_ref: unknown): void {}
  addCommand(cmd: { id: string; name: string }): void { this.registered.commands.push({ id: cmd.id, name: cmd.name }); }
  addRibbonIcon(icon: string): void { this.registered.ribbons.push(icon); }
  addSettingTab(tab: unknown): void { this.registered.settingTabs.push(tab); }
}

// Dateimodell für `instanceof` im Dateimenü (src/obsidian/commands.ts); Tests setzen `path` selbst.
export class TAbstractFile { path = ""; name = ""; }
export class TFile extends TAbstractFile { extension = "md"; }
export class TFolder extends TAbstractFile {}

export function getLanguage(): string { return "en"; }
/** Wie Obsidian: Schrägstriche vereinheitlichen, doppelte und Rand-Schrägstriche weg (für den vendorten resolve-link). */
export function normalizePath(path: string): string { return path.replace(/\\/g, "/").replace(/\/+/g, "/").replace(/^\/|\/$/g, "") || "/"; }
/** Strg oder Cmd öffnet einen neuen Tab, sonst kein Modifikator (für den vendorten open-note). */
export const Keymap = { isModEvent: (e?: { ctrlKey?: boolean; metaKey?: boolean } | null): "tab" | false => (e?.ctrlKey === true || e?.metaKey === true ? "tab" : false) };
export const apiVersion = "1.15.1";
/** Nur die Felder, die src/ liest. */
export const Platform = { isMobile: false, isDesktopApp: true };

// Nur damit `import { requestUrl } from "obsidian"` im vendorten inline-images auflöst; Tests reichen eigene `ports` durch.
export function requestUrl(): Promise<never> { return Promise.reject(new Error("requestUrl: im Test nicht verfügbar")); }

// Oberfläche: nur Bausteine, die Ansicht, Hub und Einstellungsreiter beim Laden brauchen. Die DOM-Helfer (createDiv, empty, …) kommen aus tests/obsidian/dom-polyfill.ts.
// In der node-Umgebung (ohne jsdom) gibt es kein Dokument; Tests, die den Inhalt lesen, laufen unter jsdom.
function makeEl(): HTMLElement { return typeof document === "undefined" ? ({} as HTMLElement) : document.createElement("div"); }

export function setIcon(el: Element, name: string): void { el.setAttribute("data-icon", name); }

export class ItemView {
  app: unknown;
  leaf: unknown;
  contentEl: HTMLElement;
  events: unknown[] = [];
  constructor(leaf: { app?: unknown }) {
    this.leaf = leaf;
    this.app = leaf.app;
    this.contentEl = makeEl();
  }
  registerEvent(ref: unknown): void { this.events.push(ref); }
}

export class PluginSettingTab {
  app: unknown;
  plugin: unknown;
  containerEl: HTMLElement;
  constructor(app: unknown, plugin: unknown) {
    this.app = app;
    this.plugin = plugin;
    this.containerEl = makeEl();
  }
  refreshDomState(): void {}
}

export class AbstractInputSuggest<T> {
  value = "";
  constructor(public app: unknown, public inputEl: HTMLInputElement) { void this.inputEl; }
  setValue(v: string): void { this.value = v; }
  close(): void {}
  getSuggestions(_query: string): T[] { return []; }
}

// Link-Hilfen für src/obsidian/render.ts: gleiche Schnittstelle wie Obsidians, vereinfacht (Teilung am ersten `#`, Überschrift ohne Sonderzeichen).
export function parseLinktext(linktext: string): { path: string; subpath: string } {
  const i = linktext.indexOf("#");
  return i < 0 ? { path: linktext, subpath: "" } : { path: linktext.slice(0, i), subpath: linktext.slice(i) };
}
export function stripHeading(heading: string): string {
  return heading.replace(/[!"#$%&()*+,.:;<=>?@^`{|}~/[\]\\]/g, " ").replace(/\s+/g, " ").trim();
}

// Für das vendorte confirm.ts (class ConfirmModal extends Modal) und die Meldungen des Befehls „Insert export recipe“. Tests reichen das Bestätigen selbst durch; hier nur, damit der Import auflöst.
export class Modal {
  titleEl: HTMLElement = makeEl();
  contentEl: HTMLElement = makeEl();
  constructor(public app: unknown) {}
  open(): void {}
  close(): void {}
}
export class ButtonComponent {
  buttonEl: HTMLElement = makeEl();
  constructor(_el: HTMLElement) { void _el; }
  setButtonText(): this { return this; }
  onClick(): this { return this; }
  setCta(): this { return this; }
}
/** Merkt die Texte aller Meldungen; Tests lesen `Notice.messages` und leeren sie vorher. */
export class Notice {
  static messages: string[] = [];
  constructor(message: string) { Notice.messages.push(message); }
}
