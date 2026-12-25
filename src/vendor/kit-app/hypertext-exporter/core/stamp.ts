// vendored from obsidian-kit@0.170.0, src/apps/hypertext-exporter/core/stamp.ts — do not hand-edit; re-vendor via tools/sync-kit.sh
// Stempel (Bauplan Task 10, Spec 10.8): die Umgebung, in der die Seite entstand, als `<meta>`-Zeilen im Kopf (`headMeta` von `buildScreenDocument`).
// Kein Datum, keine Uhrzeit, kein Pfad: Der Stempel gehört zur Datei und damit zur Byte-Gleichheit. Ändert sich die Umgebung, ändert sich die Datei sichtbar an dieser Stelle.
import { compareCodePoints } from '../../../kit/name-order';
import type { HeadMeta } from '../../../kit/screen-document';
import type { BlocksMode } from './types';

export interface StampInput {
  pluginVersion: string;
  obsidianVersion: string;
  obsidianLang: string;
  themeKey: string;
  themeSha256: string;
  /** Nur gesetzt, wenn die Theme-Datei `ht-sharing: internal` sagt (Spec 10.13). */
  themeSharing?: 'internal';
  blocks: BlocksMode;
  embeds: 'static';
  remoteImages: 'skip' | 'embed';
  /** Nur bei `stamp: full`: alle aktivierten Community-Plugins; der Stempel ordnet sie selbst nach `id`. */
  plugins?: Array<{ id: string; version: string }>;
}

/**
 * Die `meta`-Zeilen des Stempels (`name`, `content`), in fester Reihenfolge: Plugin-Version, Obsidian-Version und -Sprache, Thema und seine Prüfsumme, Schalter,
 * dann (nur mit `plugins`) je ein `ht-plugin` nach `id`. Die Werte maskiert das Kit beim Schreiben. Die Plugins sortiert der Stempel nach `id`
 * (Codepunkt, `compareCodePoints` des Kits), bei gleicher `id` nach Version.
 */
export function stampMeta(input: StampInput): HeadMeta[] {
  const rows: Array<[string, string]> = [
    ['ht-plugin-version', input.pluginVersion],
    ['ht-obsidian-version', input.obsidianVersion],
    ['ht-obsidian-lang', input.obsidianLang],
    ['ht-theme', input.themeKey],
    ['ht-theme-sha256', input.themeSha256],
    ...(input.themeSharing === undefined ? [] : [['ht-theme-sharing', input.themeSharing] as [string, string]]),
    ['ht-blocks', input.blocks],
    ['ht-embeds', input.embeds],
    ['ht-remote-images', input.remoteImages],
  ];
  const plugins = [...(input.plugins ?? [])].sort((a, b) => compareCodePoints(a.id, b.id) || compareCodePoints(a.version, b.version));
  for (const p of plugins) rows.push(['ht-plugin', `${p.id}@${p.version}`]);
  return rows.map(([name, content]) => ({ name, content }));
}
