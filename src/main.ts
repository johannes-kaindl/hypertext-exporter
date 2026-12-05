import { Plugin } from "obsidian";
import { mountHypertextExporter } from "./vendor/kit-app/hypertext-exporter";

/** Der ganze Code liegt als App im obsidian-kit (`src/apps/hypertext-exporter/`, vendort per kit-sync); hier wird sie nur eingehängt. */
export default class HypertextExporterPlugin extends Plugin {
  async onload(): Promise<void> {
    await mountHypertextExporter(this);
  }
}
