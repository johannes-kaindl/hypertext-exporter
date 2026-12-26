// vendored from obsidian-kit@0.171.2, src/apps/hypertext-exporter/core/final-check.ts — do not hand-edit; re-vendor via tools/sync-kit.sh
// Harte Endprüfung (Bauplan Task 10, Spec 10.4 und 10.8): sieht nur den fertigen Text der Seite.
// Die Marken-Prüfung über die ganze Seite (`mark.duplicate`, `mark.missing-target`) macht allein die Kit-Funktion `checkAnchors` (Bestellung 6).
import { checkAnchors } from '../../../kit/anchor-check';
import { linkScheme } from '../../../kit/link-guard';
import { dataUrlToBytes } from '../../../kit/data-url';
import { decodeEntities } from '../../../kit/decode-entities';
import { guardExportTree } from '../../../kit/export-guard';
import { escapeHtmlAttr, escapeHtmlText } from '../../../kit/html-escape';
import { checkSvg } from '../../../kit/svg-guard';
import { CODES } from './finding-codes';
import type { Finding } from './types';

// Gesucht wird in der Form, die der Browser aus der Schreibweise macht (Review Etappe 10, Befund 5): ohne Groß und Klein, mit aufgelösten Entities und Prozentkodierung,
// ohne Tab und Zeilenumbruch (die ein Browser aus einer Adresse streicht). `file:` ist ein Sonderschema: `file:/` und `file:\` führen ebenso zu einer Datei.
const FORBIDDEN: Array<{ needle: string; scheme: string }> = [
  { needle: 'app://', scheme: 'app://' },
  { needle: 'capacitor://', scheme: 'capacitor://' },
  { needle: 'file:/', scheme: 'file://' },
  { needle: 'file:\\', scheme: 'file://' },
];

/** Löst Prozentkodierung auf; eine Folge, die kein gültiges UTF-8 ist, wird nur in ihren Ascii-Bytes aufgelöst, damit sie nichts verbirgt. */
function decodePercent(text: string): string {
  return text.replace(/(?:%[0-9a-f]{2})+/gi, (run) => {
    try { return decodeURIComponent(run); } catch { return run.replace(/%([0-7][0-9a-f])/gi, (_m, h: string) => String.fromCharCode(parseInt(h, 16))); }
  });
}

/** Der Text der Seite, wie ein Browser ihn als Adresse läse: Entities und Prozent aufgelöst (bis nichts mehr ändert), klein geschrieben. Tab und Umbruch bleiben für die Pfadsuche stehen. */
function readAsBrowser(html: string): string {
  let text = html;
  for (let i = 0; i < 3; i++) {
    // `&#0;` und Co. liefert der Kit-Leser wie ein Browser als U+FFFD; die Prüfung liest strenger und lässt das Zeichen weg (`fi&#0;le:` zählt als `file:`).
    const next = decodePercent(decodeEntities(text, 'html').replaceAll('\uFFFD', ''));
    if (next === text) break;
    text = next;
  }
  return text.toLowerCase();
}

/** Attribute, die eine Adresse tragen (srcset und imagesrcset tragen mehrere durch Komma getrennt, ping mehrere durch Leerraum; je Eintrag gelesen). */
const URL_ATTRS: readonly string[] = ['href', 'src', 'srcset', 'action', 'formaction', 'poster', 'data', 'xlink:href', 'background', 'cite', 'ping', 'imagesrcset'];
/** Schemata, die eine fertige Seite nie tragen darf: `file:etc/passwd` und `app:x` (ohne Schrägstriche) liest Chromium trotzdem als Datei bzw. App-Adresse. */
const FORBIDDEN_SCHEMES: ReadonlyMap<string, string> = new Map([['file', 'file://'], ['app', 'app://'], ['capacitor', 'capacitor://']]);

/** Die verbotenen Schemata, die ein URL-Attribut der geparsten Seite trägt (Schema über `linkScheme`, auch nach Prozent- und Entity-Auflösung des Werts). */
function forbiddenSchemesInTree(page: ParentNode): string[] {
  const found = new Set<string>();
  for (const el of Array.from(page.querySelectorAll('*'))) {
    for (const name of URL_ATTRS) {
      const value = el.getAttribute(name);
      if (value === null) continue;
      const parts = name === 'srcset' || name === 'imagesrcset' ? value.split(',').map((p) => p.trim().split(/\s+/)[0] ?? '') : name === 'ping' ? value.split(/\s+/) : [value];
      for (const part of parts) {
        for (const v of [part, decodePercent(decodeEntities(part, 'html').replaceAll('\uFFFD', ''))]) {
          const scheme = linkScheme(v);
          const label = scheme === null ? undefined : FORBIDDEN_SCHEMES.get(scheme);
          if (label !== undefined) found.add(label);
        }
      }
    }
  }
  return Array.from(found);
}

const USER_PATHS: readonly string[] = ['/Users/', '/home/', 'C:\\Users'];

/**
 * `error` `final.forbidden` für `app://`, `capacitor://`, `file://` (ohne Groß und Klein, auch als Entity oder Prozentkodierung geschrieben) und den Vault-Basispfad
 * (roh, `encodeURI`, `encodeURIComponent`, HTML-maskiert, in NFC und NFD, ohne Groß und Klein, auch mit aufgelösten Entities und Prozent);
 * `warning` `final.user-path` für `/Users/`, `/home/`, `C:\Users` (dürfen als Text einer Notiz vorkommen). Ein Befund je Muster, feste Reihenfolge.
 * Die Meldung nennt den Basispfad nie. `basePath` ist `null` oder leer, wo es keinen gibt (Handy): dann entfällt diese Prüfung.
 *
 * Danach die Marken der fertigen Seite `page` über `checkAnchors` (Kit): jede doppelte id `error` `mark.duplicate`, jeder Sprung `#…` ohne Ziel `error` `mark.missing-target`, in der Reihenfolge des Kits.
 */
export function finalCheck(html: string, page: HTMLElement, basePath: string | null): Finding[] {
  const findings: Finding[] = [];
  const raw = html.toLowerCase();
  const decoded = readAsBrowser(html);
  const noBreaks = decoded.replace(/[\t\n\r]/g, '');
  for (const { needle, scheme } of FORBIDDEN) {
    if (raw.includes(needle) || decoded.includes(needle) || noBreaks.includes(needle)) findings.push({ severity: 'error', code: CODES.finalForbidden, args: [scheme] });
  }
  // Zusätzlich über den Parser: Adressen ohne Schrägstriche (`file:etc/passwd`, `app:x`) trägt keine Textsuche oben.
  for (const scheme of forbiddenSchemesInTree(page)) {
    if (!findings.some((f) => f.code === CODES.finalForbidden && f.args?.[0] === scheme)) findings.push({ severity: 'error', code: CODES.finalForbidden, args: [scheme] });
  }
  if (basePath !== null && basePath !== '') {
    const needles = new Set<string>();
    for (const form of [basePath.normalize('NFC'), basePath.normalize('NFD')]) {
      for (const v of [form, encodeURI(form), encodeURIComponent(form), escapeHtmlText(form), escapeHtmlAttr(form)]) needles.add(v.toLowerCase());
    }
    // Die Seite trägt den Pfad roh, maskiert oder kodiert; beide Normalformen der Seite werden gegen beide des Pfades gelesen.
    const hay = [raw, decoded, noBreaks, raw.normalize('NFC'), raw.normalize('NFD'), decoded.normalize('NFC'), decoded.normalize('NFD')];
    if (Array.from(needles).some((n) => hay.some((h) => h.includes(n)))) {
      findings.push({ severity: 'error', code: CODES.finalForbidden, variant: 'vault-path' });
    }
  }
  for (const needle of USER_PATHS) {
    if (html.includes(needle)) findings.push({ severity: 'warning', code: CODES.finalUserPath, args: [needle] });
  }
  for (const a of checkAnchors(page)) {
    if (a.kind === 'duplicate-id') {
      findings.push({ severity: 'error', code: CODES.markDuplicate, args: [a.id, a.count] });
    } else {
      findings.push({ severity: 'error', code: CODES.markMissingTarget, args: [a.href, a.text] });
    }
  }
  return findings;
}

/** Ist `src` ein `data:image/svg+xml;base64,…`, dessen Zeichnung `checkSvg` besteht? */
function svgImageIsChecked(src: string): boolean {
  if (!/^data:image\/svg\+xml;base64,/i.test(src)) return false;
  try {
    return checkSvg(new TextDecoder().decode(dataUrlToBytes(src))).ok;
  } catch {
    return false;
  }
}


/**
 * Zweiter Schutzdurchgang (Review Etappe 10, Befund 2): der Schutzdurchgang je Notiz urteilt über den Baum, den Obsidian zeichnet. Ein Baum, der beim Schreiben und erneuten Lesen
 * etwas anderes ergibt (Mutation-XSS, etwa `<math><mtext><table><mglyph><style><img onerror>`), besteht ihn und wird erst im gelesenen Text der Seite gefährlich. Deshalb läuft
 * `guardExportTree` noch einmal auf dem neu gelesenen Text der fertigen Seite (`page`, aus `DOMParser`). Jeder Befund dort ist ein `error` `final.guard`, der Export schreibt nichts.
 *
 * Geprüft wird der Körper (Navigation und Inhalt), nicht der Kopf: der `<style>` im Kopf ist der eigene Stil der Seite und trägt Angaben (`attr(href)` im Druckblock),
 * die der Durchgang für fremden Text entfernen würde. Der Baum wird dabei verändert; Aufrufer nehmen ihn danach nicht mehr für andere Prüfungen.
 * Eine Zeichnung als Bild (`<img src="data:image/svg+xml;base64,…">`, ebenso als Vorschaubild eines Films im `poster`) setzt der Medienschritt nach `checkSvg` ein; der Durchgang lässt `data:image/svg+xml` als Ziel nicht zu (als Rahmen oder
 * Link liefe es). Hier wird ein solches Bild darum erneut mit `checkSvg` geprüft: besteht es, ist es kein Befund, sonst bleibt die Adresse stehen und der Durchgang meldet sie.
 * `ownScript` ist der Text des einen Skripts, das die Seite selbst trägt (`pageScript`); es wird vor dem Durchgang aus dem Baum genommen.
 * Alle Stellen gehen in einen Befund (Art, Element, Name, Zahl), sonst wüchse die Liste mit jedem Treffer.
 */
export function finalGuard(page: ParentNode, ownScript?: string): Finding[] {
  const body = page.querySelector('body') ?? page;
  // Das eine Skript der Seite (Suche und Aufklapp-Helfer, Prüfsumme in der CSP) gehört der Seite, nicht dem fremden Text: nur ein Skript mit genau diesem Text bleibt unbeachtet, jedes andere ist ein Befund.
  if (ownScript !== undefined) {
    for (const script of Array.from(body.querySelectorAll('script'))) if (script.textContent === ownScript) script.remove();
  }
  for (const [selector, attr] of [['img', 'src'], ['video', 'poster']] as const) {
    for (const el of Array.from(body.querySelectorAll(selector))) if (svgImageIsChecked(el.getAttribute(attr) ?? '')) el.removeAttribute(attr);
  }
  const found = guardExportTree(body);
  if (found.length === 0) return [];
  // Der Ort ist Quelltext der Seite, kein Satz: `img[src]`, `script`, bei einem Baum, der sich beim Lesen änderte (`reparse`), `#tree`.
  const labels = new Map<string, number>();
  for (const f of found) {
    const label = f.name !== undefined ? `${f.element}[${f.name}]` : f.element;
    labels.set(label, (labels.get(label) ?? 0) + 1);
  }
  const list = Array.from(labels, ([label, n]) => (n > 1 ? `${label} ×${n}` : label)).join(', ');
  return [{ severity: 'error', code: CODES.finalGuard, args: [found.length, list] }];
}
