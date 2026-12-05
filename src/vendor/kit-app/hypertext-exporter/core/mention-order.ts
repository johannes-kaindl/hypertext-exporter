// vendored from obsidian-kit@0.127.0, src/apps/hypertext-exporter/core/mention-order.ts — do not hand-edit; re-vendor via tools/sync-kit.sh
// Reihenfolge „nach erster Erwähnung in der Einstiegsnotiz, übrige danach“ (Spec 10.3, Bauplan Task 5): so ordnet der focus-crew-Vertrag die Themen.
// Rein. Das Ergebnis hängt nur von der Menge der Pfade und den Links der Einstiegsnotiz ab, nie von der Reihenfolge der Eingabe.
import { compareOrderedPaths } from '../../../kit/name-order';
import type { NoteInput } from './types';

/**
 * Die Pfade in der Reihenfolge, in der `entry.links` sie zum ersten Mal nennt; die nicht genannten danach in Namensordnung.
 * Jeder Pfad steht einmal im Ergebnis (so, wie die Eingabe ihn schreibt); Links auf Pfade außerhalb von `paths` zählen nicht. Pfade werden nach NFC verglichen.
 */
export function orderByMention(entry: NoteInput, paths: string[]): string[] {
  const wanted = new Map<string, string>();
  for (const p of paths) {
    const key = p.normalize('NFC');
    if (!wanted.has(key)) wanted.set(key, p);
  }
  const out: string[] = [];
  const seen = new Set<string>();
  for (const link of entry.links) {
    const key = link.normalize('NFC');
    const hit = wanted.get(key);
    if (hit === undefined || seen.has(key)) continue;
    seen.add(key);
    out.push(hit);
  }
  const rest = Array.from(wanted.entries()).filter(([key]) => !seen.has(key)).map(([, original]) => original);
  rest.sort(compareOrderedPaths);
  return [...out, ...rest];
}
