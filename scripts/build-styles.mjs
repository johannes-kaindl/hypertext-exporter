#!/usr/bin/env node
// Erzeugt styles.css aus den vendorten CSS-Konstanten: der Stil der App (HYPERTEXT_EXPORTER_CSS, wortgleich) und danach SETTING_BODY_HOST_CSS, den das Release 0.3.0 mitgeliefert hat (Block-Wirt in den Einstellungen). Das Kit injiziert kein CSS.
// Aufruf: `npm run styles` (nach jedem Neu-Vendoring); `tests/wiring.test.ts` vergleicht styles.css damit. Die Konstanten sind reine Literale ohne Einsetzung (Kit-Wächter), deshalb genügt der Text zwischen den Backticks.
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");

function konstante(file, name) {
  const m = new RegExp(`export const ${name}(?::\\s*string)? = \`([^\`]*)\``).exec(readFileSync(join(ROOT, file), "utf8"));
  if (!m) throw new Error(`${name} fehlt in ${file}`);
  return m[1];
}

export function buildStyles() {
  const app = konstante("src/vendor/kit-app/hypertext-exporter/css.ts", "HYPERTEXT_EXPORTER_CSS");
  const wirt = konstante("src/vendor/kit-obsidian/setting-body-host.ts", "SETTING_BODY_HOST_CSS");
  return `${app.trimEnd()}\n\n/* Block-Wirt in den Einstellungen: SETTING_BODY_HOST_CSS aus obsidian-kit, wortgleich. */\n${wirt.trim()}\n`;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) writeFileSync(join(ROOT, "styles.css"), buildStyles());
