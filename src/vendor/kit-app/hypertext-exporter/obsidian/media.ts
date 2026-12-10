// vendored from obsidian-kit@0.144.0, src/apps/hypertext-exporter/obsidian/media.ts — do not hand-edit; re-vendor via tools/sync-kit.sh
// Medien (Spec 10.11): Bilder, Audio und Video werden über `inlineMedia` des Kits als `data:` eingebettet, andere Anhänge werden ein Hinweis mit Dateiname.
// Nach einem Fehlschlag bleibt nie eine `app://`-Adresse oder ein Benutzerpfad im Baum (Spec 10.8, Review Focus). Hier steht, was dem Plugin gehört: `remote_images: skip`,
// die Prüfung eingebetteter SVG (`checkSvg`), die Befunde und die übrigen Anhänge.
import type { App } from 'obsidian';
import { CODES } from '../core/finding-codes';
import { PAGE_TEXTS, type MediaTexts } from '../core/page-texts';
import { MB } from '../core/recipe';
import type { Finding, Recipe, SetNote } from '../core/types';
import { bytesToBase64, dataUrlToBytes } from '../../../kit/data-url';
import { formatBytes } from '../../../kit/format-bytes';
import { imageSourceKind } from '../../../kit/image-source';
import { baseName, splitFileName } from '../../../kit/rel-path';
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
 * (1) `remote_images: skip` ersetzt Medien mit `http(s):`-Adresse, bevor das Kit sie laden kann;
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
): Promise<{ findings: Finding[]; mediaBytes: Record<string, number> }> {
  void app; // Die Quellen kommen als app://-Adresse aus dem Zeichner; das Kit lädt sie selbst.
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

  // (1) Medien aus dem Netz.
  if (recipe.remoteImages === 'skip') {
    for (const { el, attr } of mediaSlots(root)) {
      if (!root.contains(el)) continue;
      const src = el.getAttribute(attr) ?? '';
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
    maxBytes: recipe.outputLimitMb * MB,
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

  // (4) Wiedergabe: Bedienelemente, nur Kopfdaten, nie von selbst.
  for (const el of Array.from(root.querySelectorAll('video, audio'))) {
    el.setAttribute('controls', '');
    el.setAttribute('preload', 'metadata');
    el.removeAttribute('autoplay');
  }
  for (const { el, attr } of mediaSlots(root)) {
    if (alreadyData.get(el)?.has(attr) === true) continue;
    const info = dataUrlInfo(el.getAttribute(attr) ?? '');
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
