// Verdrahtungstest: der Code liegt als App im obsidian-kit. Hier steht, was dem Plugin gehört: Manifest, `main.ts` ruft die vendorte App, `styles.css` ist aus den vendorten Konstanten erzeugt,
// und am Obsidian-CLI stehen dieselben Befehle. Das Verhalten prüft das Kit (`tests/apps/hypertext-exporter/`).
import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";

vi.mock("obsidian", () => import("./vendor/kit/obsidian-mock"));

import { Plugin } from "obsidian";
import { buildStyles } from "../scripts/build-styles.mjs";
import HypertextExporterPlugin from "../src/main";
import { SETTING_BODY_HOST_CSS } from "../src/vendor/kit-obsidian/setting-body-host";
import { DEFAULT_SETTINGS, type HypertextExporterSeam } from "../src/vendor/kit-app/hypertext-exporter";
import { HYPERTEXT_EXPORTER_CSS } from "../src/vendor/kit-app/hypertext-exporter/css";
import { validateCliEnvelope, validateCliStatus } from "../src/vendor/kit/cli-contract";
import { findVendoredCss, missingKitCss } from "./vendor/kit/kit-css";
import { makeFakeApp, runCli } from "./vendor/kit/obsidian-mock";

const manifest = JSON.parse(readFileSync("manifest.json", "utf8")) as Record<string, unknown>;
const pkg = JSON.parse(readFileSync("package.json", "utf8")) as Record<string, unknown>;
const versions = JSON.parse(readFileSync("versions.json", "utf8")) as Record<string, string>;

// Obsidians Global für das aktive Fenster; der Statusbefehl fragt dort die Sichtbarkeit.
vi.stubGlobal("activeWindow", { document: { visibilityState: "visible" } });

async function load() {
  const plugin = new (HypertextExporterPlugin as unknown as new (app: unknown, manifest: unknown) => Plugin & { onload(): Promise<void> })(makeFakeApp(), { id: "hypertext-exporter", name: "Hypertext Exporter", version: "0.0.0-test" });
  await plugin.onload();
  return plugin as unknown as HypertextExporterSeam & Plugin & { commands: Array<{ id: string; name: string }>; views: Record<string, unknown>; settingTabs: unknown[]; cliHandlers: Record<string, unknown> };
}

describe("manifest", () => {
  it("carries the values of the build plan", () => {
    expect(manifest.id).toBe("hypertext-exporter");
    expect(manifest.name).toBe("Hypertext Exporter");
    expect(manifest.version).toMatch(/^\d+\.\d+\.\d+$/);
    expect(manifest.isDesktopOnly).toBe(false);
    expect(manifest.minAppVersion).toBe("1.15.1");
    expect(manifest.author).toBe("Johannes Kaindl");
  });

  it("agrees with package.json and versions.json", () => {
    expect(pkg.version).toBe(manifest.version);
    expect(pkg.license).toBe("AGPL-3.0-or-later");
    // Den Eintrag der nächsten Version trägt release.mjs nach; die schon veröffentlichte behält ihren damaligen, niedrigeren Floor.
    const num = (v: string): number => v.split(".").reduce((n, part) => n * 1000 + Number(part), 0);
    expect(versions[manifest.version as string]).toBeDefined();
    expect(num(versions[manifest.version as string] ?? "")).toBeLessThanOrEqual(num(manifest.minAppVersion as string));
  });
});

describe("main.ts", () => {
  it("mounts the app: default settings, the one view, the six commands, the settings tab and the seam on the plugin object", async () => {
    const plugin = await load();
    expect(plugin.settings).toEqual(DEFAULT_SETTINGS);
    expect(typeof plugin.api?.exportAndWait).toBe("function");
    expect(Object.keys(plugin.views)).toEqual(["hypertext-exporter-hub"]);
    expect(plugin.commands.map((c) => c.id)).toEqual(["open-view", "export-folder", "export-current-note", "check-export", "open-export", "insert-recipe"]);
    expect(plugin.settingTabs).toHaveLength(1);
  });

  it("registers the CLI actions and answers the status in the contract", async () => {
    const plugin = await load();
    expect(Object.keys(plugin.cliHandlers)).toEqual(["hypertext-exporter:status", "hypertext-exporter:check-export", "hypertext-exporter:export", "hypertext-exporter:insert-recipe"]);
    const status = JSON.parse(await runCli(plugin, "hypertext-exporter:status", { format: "json" })) as { data: { state: Record<string, unknown> } };
    expect(validateCliEnvelope(status)).toEqual([]);
    expect(validateCliStatus(status)).toEqual([]);
    expect(status.data.state).toMatchObject({ export_destination: "besideNote", api_ready: true });
  });
});

describe("styles.css", () => {
  it("is what `npm run styles` builds: the style of the app and the block host of the settings page", () => {
    const css = readFileSync("styles.css", "utf8");
    expect(css).toBe(buildStyles());
    expect(css).toContain(HYPERTEXT_EXPORTER_CSS.trimEnd());
    expect(css).toContain(SETTING_BODY_HOST_CSS.trim());
  });

  it("carries every *_CSS constant of the vendored kit modules word for word, without a leftover placeholder", () => {
    const css = readFileSync("styles.css", "utf8");
    expect(findVendoredCss("src/vendor/kit-obsidian").length).toBeGreaterThan(0);
    // SETTING_STATUS_CSS kommt mit dem nächsten Vendoring der App in ihren Stil; bis dahin fehlt genau sie. Danach ist die Liste leer.
    const pending = css.includes(".okit-setting-status-host") ? [] : ["SETTING_STATUS_CSS"];
    expect(missingKitCss("src/vendor/kit-obsidian", css)).toEqual(pending);
    expect(css).not.toContain("${");
  });
});
