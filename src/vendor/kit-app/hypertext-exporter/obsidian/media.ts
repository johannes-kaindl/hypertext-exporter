// vendored from obsidian-kit@0.164.3, src/apps/hypertext-exporter/obsidian/media.ts — do not hand-edit; re-vendor via tools/sync-kit.sh
// Medien (Spec 10.11): Bilder, Audio und Video werden über `inlineMedia` des Kits als `data:` eingebettet, andere Anhänge werden ein Hinweis mit Dateiname
// (in der Paket-Form wird eine PDF eine Datei unter `media/` mit Link). Nach einem Fehlschlag bleibt nie eine `app://`-Adresse oder ein Benutzerpfad im Baum (Spec 10.8, Review Focus). Hier steht, was dem Plugin gehört: die Fernquellen (`remote_images`),
// die Prüfung eingebetteter SVG (`checkSvg`), die Befunde und die übrigen Anhänge.
import type { App } from 'obsidian';
import { CODES } from '../core/finding-codes';
import { PAGE_TEXTS, type MediaTexts } from '../core/page-texts';
import { MB } from '../core/recipe';
import type { Finding, PackageFile, Recipe, SetNote } from '../core/types';
import { bytesToBase64, dataUrlToBytes } from '../../../kit/data-url';
import { formatBytes } from '../../../kit/format-bytes';
import { imageSourceKind } from '../../../kit/image-source';
import { baseName, splitFileName } from '../../../kit/rel-path';
import { createMediaRegistry, sniffMediaType, type MediaEntry } from '../../../kit/media-registry';
import { checkSvg } from '../../../kit/svg-guard';
import { inlineMedia, type InlineMediaPorts } from '../../../kit-obsidian/inline-media';

const EMBED_SELECTOR = 'span.internal-embed, div.internal-embed';

/** Letztes Pfadstück eines Einbettungsziels (Alias `|…` und Anker `#…` abgeschnitten, prozentdekodiert); Pfadlogik aus dem Kit. */
function lastSegment(path: string): string {
  const cleaned = path.split('|')[0]?.split('#')[0] ?? '';
  const seg = baseName(cleaned);
  try {
    return decodeURIComponent(seg);
  } catch {
    return seg;
  }
}

function extensionOf(path: string): string {
  return splitFileName(lastSegment(path.split('?')[0] ?? '')).ext;
}

/** Dateiname für den Hinweis: `src` der umgebenden Einbettung, sonst `alt`, sonst bei einem rohen Vault-Pfad dessen letztes Stück; nie aus einer `app://`-Adresse. */
function fileNameFor(el: Element, embed: Element | null, texts: MediaTexts): string {
  const embedSrc = embed?.getAttribute('src');
  if (embedSrc) {
    const name = lastSegment(embedSrc);
    if (name) return name;
  }
  const alt = el.getAttribute('alt') ?? embed?.getAttribute('alt');
  if (alt) return alt;
  const src = el.getAttribute('src');
  if (src && imageSourceKind(src) === 'vault') {
    const name = lastSegment(src);
    if (name) return name;
  }
  return texts.fallbackName;
}

function hint(cls: string, lead: string, name: string): HTMLElement {
  return createSpan({ cls, text: `${lead} ${name}` });
}

function dataUrlInfo(src: string): { mime: string; bytes: number } | null {
  const m = /^data:([^;,]+)(?:;[^,]*)?;base64,([A-Za-z0-9+/]*={0,2})$/i.exec(src);
  if (m === null) return null;
  const b64 = m[2] ?? '';
  const pad = b64.endsWith('==') ? 2 : b64.endsWith('=') ? 1 : 0;
  return { mime: (m[1] ?? '').toLowerCase(), bytes: (b64.length / 4) * 3 - pad };
}

/** Die Fundstellen mit eingebetteter oder geladener Adresse: Element und Attribut. */
const MEDIA_SLOTS: ReadonlyArray<readonly [selector: string, attr: 'src' | 'poster']> = [
  ['img', 'src'],
  ['video', 'src'],
  ['audio', 'src'],
  ['video source, audio source', 'src'],
  ['video', 'poster'],
];

function mediaSlots(root: HTMLElement): Array<{ el: Element; attr: 'src' | 'poster' }> {
  return MEDIA_SLOTS.flatMap(([selector, attr]) => Array.from(root.querySelectorAll(selector), (el) => ({ el, attr })));
}

/**
 * Bettet die Medien unter `root` ein. Reihenfolge:
 * (1) Medien mit `http(s):`-Adresse werden ersetzt, bevor das Kit sie laden kann;
 * (2) `inlineMedia` lädt den Rest (Bild, Video samt `poster`, Audio, `source`); was nicht geht oder größer als `output_limit_mb` ist, wird ein Hinweis mit Dateiname (bei zu groß mit Größe);
 * (3) was als SVG ankommt (nach den Bytes erkannt), geht durch `checkSvg` und wird aus dem geprüften Baum neu serialisiert;
 * (4) Audio und Video bekommen Bedienelemente, laden nur Kopfdaten und spielen nie von selbst; andere Anhänge sind ein Hinweis mit Dateiname.
 * `mediaBytes` zählt die eingebetteten Bytes je MIME-Typ, jede Fundstelle.
 */
export async function embedMedia(
  app: App,
  root: HTMLElement,
  note: SetNote,
  recipe: Recipe,
  ports?: InlineMediaPorts,
  /** Im Paket und bei `auto`: jedes Medium wird direkt eine Datei der Registry (keine `data:`-Zwischenstufe, keine Größengrenze je Medium); `output_limit_mb` entscheidet dann über die Form. */
  pack?: MediaPack,
): Promise<{ findings: Finding[]; mediaBytes: Record<string, number> }> {
  const texts = PAGE_TEXTS[recipe.lang].media;
  const findings: Finding[] = [];
  const mediaBytes: Record<string, number> = {};
  const embedOf = (el: Element): Element | null => el.closest(EMBED_SELECTOR);
  /** Ersetzt die ganze Einbettung, wenn das Medium ihr einziger Inhalt ist, sonst nur das Medium. */
  const replace = (el: Element, embed: Element | null, by: HTMLElement): void => {
    const sole = embed !== null && embed.querySelectorAll('img, video, audio').length === 1;
    (sole && embed !== null ? embed : el).replaceWith(by);
  };
  const add = (severity: Finding['severity'], code: string, args: readonly string[], variant?: string): void => {
    findings.push({ severity, code, ...(variant !== undefined ? { variant } : {}), args, notePath: note.path });
  };

  const alreadyData = new Map<Element, Set<string>>();
  for (const { el, attr } of mediaSlots(root)) {
    if (!/^data:/i.test(el.getAttribute(attr) ?? '')) continue;
    alreadyData.set(el, (alreadyData.get(el) ?? new Set<string>()).add(attr));
  }

  // (1) Medien aus dem Netz. `renderNote` hat ihre Adresse schon nach `data-ht-remote-*` gelegt, damit der Zeichner sie nicht lädt. `embed` ist nicht gebaut und lädt darum auch nichts.
  for (const { el, attr } of mediaSlots(root)) {
    if (!root.contains(el)) continue;
    const parked = el.getAttribute(`data-ht-remote-${attr}`);
    el.removeAttribute(`data-ht-remote-${attr}`);
    const src = parked ?? el.getAttribute(attr) ?? '';
    if (imageSourceKind(src) !== 'remote') continue;
    const label = el.getAttribute('alt') || src;
    const lead = el.tagName.toLowerCase() === 'img' ? texts.remoteSkipped : texts.remoteSkippedMedia;
    const wrap = createSpan({ cls: 'ht-media-remote' });
    wrap.appendText(`${lead} `);
    wrap.createEl('a', { text: label, href: src, attr: { rel: 'noopener' } });
    add('info', CODES.mediaRemoteSkipped, [label]);
    if (attr === 'poster') {
      el.removeAttribute('poster');
      continue;
    }
    if (el.tagName.toLowerCase() !== 'source') {
      replace(el, embedOf(el), wrap);
      continue;
    }
    const owner = el.parentElement;
    el.remove();
    if (owner !== null && !owner.getAttribute('src') && owner.querySelector('source') === null) replace(owner, embedOf(owner), wrap);
  }
  // Untertitelspuren lädt die Seite nicht nach (CSP); eine mit Adresse im Baum hielte die Endprüfung an.
  for (const track of Array.from(root.querySelectorAll('video track, audio track'))) {
    if (/^data:/i.test(track.getAttribute('src') ?? '')) continue;
    add('info', CODES.mediaLater, [lastSegment(track.getAttribute('src') ?? '') || texts.fallbackName]);
    track.remove();
  }

  // (2) Laden und einbetten.
  await inlineMedia(root, {
    ports,
    ...(pack === undefined ? { maxBytes: recipe.outputLimitMb * MB } : { registry: pack }),
    onFail(failure) {
      if (failure.reason === 'too-large') add('warning', CODES.mediaNotEmbedded, [failure.name, formatBytes(failure.bytes ?? 0)], 'too-large');
      else add('warning', CODES.mediaNotEmbedded, [failure.name]);
    },
    hint: (failure) => hint('ht-media-missing', texts.notEmbedded, failure.reason === 'too-large' ? `${failure.name} (${formatBytes(failure.bytes ?? 0)})` : failure.name),
  });

  // (3) SVG nach checkSvg.
  for (const img of Array.from(root.querySelectorAll('img'))) {
    if (alreadyData.has(img)) continue;
    const src = img.getAttribute('src') ?? '';
    if (!/^data:image\/svg\+xml/i.test(src)) continue;
    const embed = embedOf(img);
    const name = fileNameFor(img, embed, texts);
    const reject = (detail: string): void => {
      if (detail === '') add('warning', CODES.mediaSvgRejected, [name]);
      else add('warning', CODES.mediaSvgRejected, [name, detail], 'problems');
      replace(img, embed, hint('ht-media-missing', texts.notEmbedded, name));
    };
    let text: string;
    try {
      text = new TextDecoder().decode(dataUrlToBytes(src));
    } catch {
      reject('');
      continue;
    }
    const verdict = checkSvg(text);
    if (!verdict.ok) {
      reject(verdict.problems.map((p) => p.code).join(', '));
      continue;
    }
    const bytes = new TextEncoder().encode(new XMLSerializer().serializeToString(verdict.svg));
    img.setAttribute('src', `data:image/svg+xml;base64,${bytesToBase64(bytes)}`);
  }

  // Eine SVG, die die Registry abgelehnt hat (Paket-Form): derselbe Befund und Hinweis wie oben; ein `poster` entfällt.
  if (pack !== undefined) {
    for (const { el, attr } of mediaSlots(root)) {
      const detail = pack.rejected.get(el.getAttribute(attr) ?? '');
      if (detail === undefined || !root.contains(el)) continue;
      if (attr === 'poster') { el.removeAttribute('poster'); continue; }
      const embed = embedOf(el);
      const name = fileNameFor(el, embed, texts);
      if (detail === '') add('warning', CODES.mediaSvgRejected, [name]);
      else add('warning', CODES.mediaSvgRejected, [name, detail], 'problems');
      replace(el, embed, hint('ht-media-missing', texts.notEmbedded, name));
    }
  }

  // (4) Wiedergabe: Bedienelemente, nur Kopfdaten, nie von selbst.
  for (const el of Array.from(root.querySelectorAll('video, audio'))) {
    el.setAttribute('controls', '');
    el.setAttribute('preload', 'metadata');
    el.removeAttribute('autoplay');
  }
  for (const { el, attr } of mediaSlots(root)) {
    if (alreadyData.get(el)?.has(attr) === true) continue;
    const value = el.getAttribute(attr) ?? '';
    const file = pack?.entry(value);
    const info = file === undefined ? dataUrlInfo(value) : { mime: file.mediaType, bytes: file.data.length };
    if (info !== null) mediaBytes[info.mime] = (mediaBytes[info.mime] ?? 0) + info.bytes;
  }

  // Andere Anhänge (PDF und ähnliches): ein Hinweis; eine Einbettung ohne Datei ist nicht eingebettet.
  for (const embed of Array.from(root.querySelectorAll(EMBED_SELECTOR))) {
    if (embed.classList.contains('markdown-embed')) continue;
    // Schon behandelt oder mit Inhalt (Medium, Hinweis): nur leere Anhang-Einbettungen bleiben übrig.
    if (embed.querySelector('img, video, audio, .ht-media-missing, .ht-media-later, .ht-media-remote') !== null) continue;
    const ext = extensionOf(embed.getAttribute('src') ?? '');
    if (ext === '' || ext === 'md') continue;
    const name = fileNameFor(embed, embed, texts);
    // Paket-Form: eine PDF (am Dateikopf erkannt, nie nach der Endung allein) wird eine Datei des Pakets und ein Link darauf.
    const pdf = pack !== undefined && ext === 'pdf' ? await pdfBytes(app, embed.getAttribute('src') ?? '', note.path) : null;
    if (pack !== undefined && pdf !== null) {
      const ref = pack.add({ data: pdf, mediaType: 'application/pdf' });
      embed.replaceWith(createEl('a', { cls: 'ht-media-file', text: name, href: ref.href }));
      mediaBytes[ref.mediaType] = (mediaBytes[ref.mediaType] ?? 0) + pdf.length;
      continue;
    }
    // Obsidian zeichnet eine fehlende Datei als `mod-empty-attachment` oder `mod-empty` (Klassen laut obsidian-kit `render-note`, das daran `embed-missing` meldet), ältere Fassungen als `is-unresolved`.
    if (['is-unresolved', 'mod-empty', 'mod-empty-attachment'].some((c) => embed.classList.contains(c))) {
      embed.replaceWith(hint('ht-media-missing', texts.notEmbedded, name));
      add('warning', CODES.mediaNotEmbedded, [name]);
    } else {
      embed.replaceWith(hint('ht-media-later', texts.later, name));
      add('info', CODES.mediaLater, [name]);
    }
  }

  return { findings, mediaBytes };
}

/** Die Bytes der eingebetteten Datei, wenn sie wirklich eine PDF ist; sonst `null`. */
async function pdfBytes(app: App, src: string, from: string): Promise<Uint8Array | null> {
  const link = src.split('|')[0]?.split('#')[0] ?? '';
  const file = app.metadataCache.getFirstLinkpathDest(link, from);
  if (file === null) return null;
  try {
    const data = new Uint8Array(await app.vault.readBinary(file));
    return sniffMediaType(data) === 'application/pdf' ? data : null;
  } catch {
    return null;
  }
}

/** Die Links auf Datei-Anhänge des Pakets (nur `embedMedia` setzt die Klasse; die Adresse muss eine Datei der Registry sein). */
function fileLinks(root: HTMLElement, pack: MediaPack): Array<{ el: Element; file: MediaEntry }> {
  return Array.from(root.querySelectorAll('a.ht-media-file')).flatMap((el) => {
    const file = pack.entry(el.getAttribute('href') ?? '');
    return file === undefined ? [] : [{ el, file }];
  });
}

const PACKAGE_TYPES = /^(image\/(png|jpeg|gif|webp|avif|svg\+xml)|audio\/[\w.+-]+|video\/[\w.+-]+)$/;
const REJECTED_PREFIX = 'ht-rejected:';

/** Die Mediendateien eines Laufs in der Paket-Form: die Registry für `inlineMedia` und `externalizeMedia`, jede SVG nur nach `checkSvg`. */
export interface MediaPack {
  add(input: { data: Uint8Array; mediaType?: string; name?: string }): { href: string; mediaType: string; duplicate: boolean };
  /** Platzhalter-Adresse einer abgelehnten SVG → Probleme (leer, wenn ohne Angabe). */
  rejected: ReadonlyMap<string, string>;
  entry(href: string): MediaEntry | undefined;
  entries(): MediaEntry[];
}

export function createMediaPack(): MediaPack {
  const registry = createMediaRegistry();
  const byHref = new Map<string, MediaEntry>();
  const rejected = new Map<string, string>();
  return {
    rejected,
    add(input) {
      let { data } = input;
      const declared = (input.mediaType ?? '').toLowerCase();
      if (sniffMediaType(data) === 'image/svg+xml' || declared === 'image/svg+xml') {
        // Eine Datei kann man direkt öffnen, dort liefe Skript: nur die geprüfte und neu serialisierte Fassung wird zur Datei.
        const verdict = checkSvg(new TextDecoder().decode(data));
        if (!verdict.ok) {
          const href = `${REJECTED_PREFIX}${rejected.size}`;
          rejected.set(href, verdict.problems.map((p) => p.code).join(', '));
          return { href, mediaType: 'image/svg+xml', duplicate: false };
        }
        data = new TextEncoder().encode(new XMLSerializer().serializeToString(verdict.svg));
      }
      const ref = registry.add({ ...input, data });
      if (!ref.duplicate) byHref.set(ref.href, { href: ref.href, hash: ref.hash, mediaType: ref.mediaType, data });
      return ref;
    },
    entry: (href) => byHref.get(href),
    entries: () => registry.entries(),
  };
}

/** Länge der `data:`-Adresse einer Datei, ohne sie zu bilden. */
const dataUrlLength = (entry: MediaEntry): number => `data:${entry.mediaType};base64,`.length + 4 * Math.ceil(entry.data.length / 3);

/** Um wie viele Bytes die Seite unter `root` wüchse, stünde jede Datei des Pakets wieder als `data:` darin (jede Fundstelle zählt). */
export function inlineGrowth(root: HTMLElement, pack: MediaPack): number {
  let growth = 0;
  for (const { el, attr } of mediaSlots(root)) {
    const file = pack.entry(el.getAttribute(attr) ?? '');
    if (file !== undefined) growth += dataUrlLength(file) - file.href.length;
  }
  return growth;
}

/**
 * Ein-Datei-Form bei `auto`: die Dateien unter `root` werden `data:`-Adressen (je Datei einmal kodiert). Ein Datei-Anhang hat in dieser Form keinen Platz (ein `data:`-Link öffnet kein Browser):
 * er wird der Hinweis, die Namen kommen zurück. Verändert `root`.
 */
export function inlinePackMedia(root: HTMLElement, pack: MediaPack, lead: string = PAGE_TEXTS.en.media.later): string[] {
  const left: string[] = [];
  for (const { el } of fileLinks(root, pack)) {
    const name = el.textContent ?? '';
    left.push(name);
    el.replaceWith(hint('ht-media-later', lead, name));
  }
  const urls = new Map<string, string>();
  for (const { el, attr } of mediaSlots(root)) {
    const file = pack.entry(el.getAttribute(attr) ?? '');
    if (file === undefined) continue;
    let url = urls.get(file.href);
    if (url === undefined) {
      url = `data:${file.mediaType};base64,${bytesToBase64(file.data)}`;
      urls.set(file.href, url);
    }
    el.setAttribute(attr, url);
  }
  return left;
}

/**
 * Paket-Form (Spec 10.11): was unter `root` noch als `data:` steht (in der Notiz selbst geschrieben), wird ebenfalls eine Datei `media/<hash>.<endung>`; geliefert werden die Dateien, die
 * die Seite wirklich nennt. Verändert `root`; der Aufrufer gibt eine Kopie. Ein Typ außerhalb der Bilder, Töne und Filme bleibt `data:`; eine abgelehnte SVG bleibt `data:` im `<img>`, wo nichts läuft.
 */
export function externalizeMedia(root: HTMLElement, pack: MediaPack = createMediaPack()): PackageFile[] {
  const used = new Set<string>();
  for (const { el, attr } of mediaSlots(root)) {
    const src = el.getAttribute(attr) ?? '';
    const info = dataUrlInfo(src);
    if (info === null) { used.add(src); continue; }
    const data = dataUrlToBytes(src);
    const type = sniffMediaType(data) ?? info.mime;
    if (!PACKAGE_TYPES.test(type)) continue;
    const ref = pack.add({ data, mediaType: info.mime === 'image/svg+xml' ? info.mime : type });
    if (pack.rejected.has(ref.href)) continue;
    el.setAttribute(attr, ref.href);
    used.add(ref.href);
  }
  for (const { file } of fileLinks(root, pack)) used.add(file.href);
  return pack.entries().filter((e) => used.has(e.href)).map((e) => ({ path: e.href, data: e.data }));
}
