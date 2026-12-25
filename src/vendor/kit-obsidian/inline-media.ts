// vendored from obsidian-kit@0.170.0, src/obsidian/inline-media.ts — do not hand-edit; re-vendor via tools/sync-kit.sh
// Medien eines gerenderten Dokuments einbetten: Bild, Video (samt `poster`), Audio und `source` — jedes Medium einmal gelesen, der Typ am Dateikopf, das Ziel `data:` oder ein Eintrag im Paket.
//
// Nachfolger von `inlineImages` für Ausgaben, die mehr als Bilder tragen (hypertext-exporter, Spec 2026-11-18 Abschnitt 7.3 E1 und 10.11, Bestellung Reihenfolge 15). `inlineImages` bleibt für den Druck (nur `img`,
// Fehlschlag lässt das Bild stehen); hier gilt die Regel des Exports: **was nicht eingebettet werden kann, wird ein Hinweis mit Dateiname, nie bleibt eine app://-Adresse oder ein Vault-Pfad im Baum.**
//
// Herkunft und Unterschiede zu `inlineImages` (jeder mit Grund):
//  1. Elemente: `img[src]`, `video[src]` und `video[poster]`, `audio[src]`, `source[src]` unter `video` oder `audio` (`source` unter `picture` trägt `srcset`, das fasst dieser Baustein nicht an).
//  2. Lesen: jede verschiedene Quelle wird einmal geholt (`reads`), egal wie oft sie im Dokument steht. Gleicher Inhalt unter verschiedenen Quellen wird über die SHA-256-Prüfsumme erkannt: im Paket ein Eintrag
//     (`media-registry` aus code-kit: gleicher Inhalt, gleicher Name), als `data:` wird die Base64-Form einmal gebildet. Grund: ein Video von 80 MB, zweimal eingebettet, kostete sonst zweimal Arbeit und Speicher.
//  3. Typ: zuerst die Kennung am Dateikopf (`sniffMediaType`, PNG, JPEG, GIF, WebP, AVIF, PDF, MP3, WAV, Ogg, MP4/M4A, WebM), dann der Header der Antwort, dann die Endung; bei Bildern zuletzt `imageMime` (kennt SVG-Text).
//     Ein Typ, der nicht zum Element passt (ein PDF unter `<img>`, ein Bild unter `<video>`), ist ein Fehlschlag `wrong-type`, kein stilles Einbetten. `inlineImages` trug jeden Typ ein.
//  4. Fehlschlag: Hinweis statt Rest. `<img>`, `<video>`, `<audio>` werden durch einen Hinweis ersetzt (steht das Medium allein in einer `internal-embed`, ersetzt der Hinweis die ganze Einbettung; in einer eingebetteten Notiz nur das Medium, ihr Text bleibt); ein `<source>`, das
//     nicht geht, entfällt, und ein `<video>`/`<audio>` ohne jede Quelle wird zum Hinweis; ein `poster`, das nicht geht, entfällt (das Video bleibt). `inlineImages` ließ die alte Adresse stehen.
//  5. Größe: `maxBytes` gilt nur für `data:` (eine Datei im Paket kostet das Dokument nichts); darüber ist es ein Fehlschlag `too-large` mit Größe, damit der Aufrufer „Hinweis mit Dateiname und Größe“ bauen kann.
//  6. Reihenfolge, Frist und Ports wie `inlineImages` (nacheinander, 15 s je Quelle, Ports `fetchLocal` und `fetchRemote`), damit ein Plugin dieselben Ports für beide Bausteine hält.
//
// Das Paket: `registry` ist `createMediaRegistry()` aus code-kit (`pure/media-registry`); ihre `entries()` schreibt der Aufrufer in das Paket. Ohne `registry` wird `data:` gebaut.
// Texte des Hinweises vom Plugin (`hint` baut das Element selbst); `INLINE_MEDIA_STRINGS_EN/DE` sind Vorgaben.

import { requestUrl } from "obsidian";
import { realClock, type ClockPort } from "./clock";
import { withTimeout } from "../kit/timeout";
import { bytesToBase64 } from "../kit/data-url";
import { sha256Hex } from "../kit/sha256";
import { sniffMediaType, mediaTypeForName } from "../kit/media-registry";
import { imageMime, imageSourceKind } from "../kit/image-source";
import type { ImageAnswer, InlineImagesPorts } from "./inline-images";

/** Lade-Ports; dieselbe Form wie bei `inlineImages`, damit ein Plugin sie für beide Bausteine hält. */
export type InlineMediaPorts = InlineImagesPorts;
export type MediaAnswer = ImageAnswer;

/** Die Teilmenge der Medien-Registry, die dieser Baustein braucht (`createMediaRegistry()` erfüllt sie). */
export interface InlineMediaPackage {
  add(input: { data: Uint8Array; mediaType?: string; name?: string }): { href: string; mediaType: string; duplicate: boolean };
}

export type InlineMediaFailureReason = "unreadable" | "timeout" | "error" | "too-large" | "wrong-type";

export interface InlineMediaFailure {
  /** Die Quelle, wie sie im Dokument stand (kann eine app://-Adresse sein; sie bleibt nicht im Baum, sondern steht nur hier zum Protokollieren). */
  src: string;
  /** Dateiname für den Hinweis: Ziel der Einbettung, sonst `alt`, sonst das letzte Stück der Quelle; nie eine ganze Adresse oder ein Pfad. */
  name: string;
  reason: InlineMediaFailureReason;
  /** Betroffenes Element: `poster` für das Attribut eines `<video>`. */
  element: "img" | "video" | "audio" | "source" | "poster";
  /** Größe in Byte, wenn gelesen (`too-large`, `wrong-type`). */
  bytes?: number;
  /** Erkannter Typ bei `wrong-type`. */
  mediaType?: string;
  error?: unknown;
}

export interface InlineMediaStrings { notEmbedded: (name: string) => string }
export interface InlineMediaStringsOverride extends Partial<InlineMediaStrings> { lang?: "en" | "de" }
export const INLINE_MEDIA_STRINGS_EN: InlineMediaStrings = { notEmbedded: (name) => `Not embedded: ${name}` };
export const INLINE_MEDIA_STRINGS_DE: InlineMediaStrings = { notEmbedded: (name) => `Nicht eingebettet: ${name}` };

export interface InlineMediaOptions {
  /** Paket-Eintrag statt `data:`: `createMediaRegistry()` aus code-kit. */
  registry?: InlineMediaPackage;
  /** Obergrenze je Medium in Byte, nur für `data:` (Paket: unbegrenzt). Darüber: Fehlschlag `too-large`. */
  maxBytes?: number;
  /** Frist je Quelle in Millisekunden; Vorgabe 15 000. */
  timeoutMs?: number;
  /** Baut den Hinweis anstelle des Standard-Spans (Klasse `okit-media-missing`). */
  hint?: (failure: InlineMediaFailure) => HTMLElement;
  strings?: InlineMediaStringsOverride;
  /** Meldet jeden Fehlschlag sofort (zusätzlich zu `failed`). */
  onFail?: (failure: InlineMediaFailure) => void;
  clock?: ClockPort;
  ports?: InlineMediaPorts;
}

export interface InlineMediaResult {
  /** Ersetzte Attribute (jede Fundstelle zählt, auch eine doppelte). */
  inlined: number;
  /** Tatsächliche Ladevorgänge: jede verschiedene Quelle einmal. */
  reads: number;
  /** Fundstellen, die ohne neuen Inhalt auskamen (gleiche Quelle oder gleicher Inhalt). */
  duplicates: number;
  /** Eingebettete Bytes je Typ, jeder Inhalt einmal gezählt. */
  bytesByType: Record<string, number>;
  failed: InlineMediaFailure[];
}

export const INLINE_MEDIA_TIMEOUT_MS = 15000;

const defaultPorts: InlineMediaPorts = {
  async fetchLocal(src) {
    const res = await activeWindow.fetch(src);
    return { ok: res.ok, bytes: new Uint8Array(await res.arrayBuffer()), contentType: res.headers.get("content-type") ?? "" };
  },
  async fetchRemote(src) {
    const res = await requestUrl({ url: src, throw: false });
    return { ok: res.status >= 200 && res.status < 300, bytes: new Uint8Array(res.arrayBuffer), contentType: res.headers["content-type"] ?? "" };
  },
};

export function resolveInlineMediaStrings(override?: InlineMediaStringsOverride): InlineMediaStrings {
  const base = override?.lang === "de" ? INLINE_MEDIA_STRINGS_DE : INLINE_MEDIA_STRINGS_EN;
  if (!override) return base;
  return { notEmbedded: override.notEmbedded ?? base.notEmbedded };
}

type Kind = "image" | "av";
interface Slot { el: HTMLElement; attr: "src" | "poster"; kind: Kind; tag: "img" | "video" | "audio" | "source" | "poster" }

/** Typ der Bytes: Kennung am Dateikopf vor Header vor Endung; Bilder zuletzt über `imageMime` (SVG-Text). `null` heißt unbekannt. */
export function resolveMediaType(bytes: Uint8Array, header: string, src: string, kind: Kind): string | null {
  const sniffed = sniffMediaType(bytes);
  if (sniffed !== null) return sniffed;
  const h = header.split(";")[0]?.trim().toLowerCase() ?? "";
  if (/^(image|audio|video)\//.test(h) || h === "application/pdf") return h;
  const byName = mediaTypeForName((src.split(/[?#]/)[0] ?? "").split("/").pop() ?? "");
  if (byName !== null) return byName;
  if (kind === "image") {
    const t = imageMime("", bytes, src);
    return t === "application/octet-stream" ? null : t;
  }
  return null;
}

/** Passt der Typ zum Element? Bilder tragen `image/*`; Audio, Video und `source` tragen `audio/*` oder `video/*` (eine MP4-Tondatei erkennt der Kopf als `video/mp4`). */
function fits(mediaType: string, kind: Kind): boolean {
  return kind === "image" ? mediaType.startsWith("image/") : mediaType.startsWith("audio/") || mediaType.startsWith("video/");
}

function lastSegment(path: string): string {
  const cleaned = (path.split("|")[0] ?? "").split("#")[0]?.split("?")[0] ?? "";
  const seg = cleaned.slice(cleaned.lastIndexOf("/") + 1);
  try { return decodeURIComponent(seg); } catch { return seg; }
}

const hasCls = (el: HTMLElement | null, c: string): boolean => el?.classList.contains(c) === true;

/** Die umgebende Einbettung (`internal-embed`), wenn es eine gibt. */
function embedOf(el: HTMLElement): HTMLElement | null {
  for (let p = el.parentElement; p !== null; p = p.parentElement) if (hasCls(p, "internal-embed")) return p;
  return null;
}

function nameFor(el: HTMLElement, src: string): string {
  const embed = embedOf(el);
  const target = embed?.getAttribute("src");
  if (target) { const n = lastSegment(target); if (n !== "") return n; }
  const alt = el.getAttribute("alt") ?? embed?.getAttribute("alt");
  if (alt) return alt;
  if (!/^(data|blob):/i.test(src)) { const n = lastSegment(src); if (n !== "") return n; }
  return "media";
}

/** Ersetzt das Medium `el` durch `hint`. Bei `![[bild.png]]` geht die ganze Einbettung mit, bei einer eingebetteten Notiz nie: Mit ihr verschwände deren Text (Welle 50, gemessen in Obsidian 1.16.2). */
export function replaceMedium(el: HTMLElement, hint: HTMLElement): void {
  const embed = embedOf(el);
  const text = (of: HTMLElement): string => (of.textContent ?? "").trim();
  const sole = embed !== null && !hasCls(embed, "markdown-embed") && embed.querySelectorAll("img, video, audio").length === 1 && text(embed) === text(el);
  const target = sole ? embed : el;
  const parent = target.parentElement;
  if (parent === null) return;
  parent.insertBefore(hint, target);
  target.remove();
}

interface Loaded { bytes: Uint8Array; header: string }
type Load = { ok: true; loaded: Loaded } | { ok: false; reason: "unreadable" | "timeout" | "error"; error?: unknown };

/** Bettet jedes Medium unter `root` ein; siehe Kopfkommentar. Wirft nie. */
export async function inlineMedia(root: HTMLElement, opts: InlineMediaOptions = {}): Promise<InlineMediaResult> {
  const ports = opts.ports ?? defaultPorts;
  const clock = opts.clock ?? realClock;
  const timeoutMs = opts.timeoutMs ?? INLINE_MEDIA_TIMEOUT_MS;
  const strings = resolveInlineMediaStrings(opts.strings);
  const result: InlineMediaResult = { inlined: 0, reads: 0, duplicates: 0, bytesByType: {}, failed: [] };

  const loads = new Map<string, Promise<Load>>();
  const load = (src: string): Promise<Load> => {
    let p = loads.get(src);
    if (p === undefined) {
      result.reads += 1;
      p = (async (): Promise<Load> => {
        try {
          const got = await withTimeout(imageSourceKind(src) === "remote" ? ports.fetchRemote(src) : ports.fetchLocal(src), timeoutMs, clock);
          if (got.timedOut) return { ok: false, reason: "timeout" };
          if (!got.value.ok) return { ok: false, reason: "unreadable" };
          return { ok: true, loaded: { bytes: got.value.bytes, header: got.value.contentType } };
        } catch (error) {
          return { ok: false, reason: "error", error };
        }
      })();
      loads.set(src, p);
    }
    return p;
  };

  // Inhalt → fertige data:-Adresse; ein Inhalt wird nur einmal zu Base64.
  const dataByHash = new Map<string, string>();
  /** Elemente, die schon ersetzt oder entfernt sind (ein `<video>` mit `poster` hat zwei Fundstellen). */
  const dead = new Set<HTMLElement>();

  const slots: Slot[] = [];
  for (const el of Array.from(root.querySelectorAll<HTMLElement>("img, video, audio, source"))) {
    const tag = el.tagName.toLowerCase();
    if (tag === "img") slots.push({ el, attr: "src", kind: "image", tag: "img" });
    else if (tag === "video" || tag === "audio") {
      slots.push({ el, attr: "src", kind: "av", tag });
      if (tag === "video") slots.push({ el, attr: "poster", kind: "image", tag: "poster" });
    } else if (tag === "source") {
      const owner = el.parentElement?.tagName.toLowerCase();
      if (owner === "video" || owner === "audio") slots.push({ el, attr: "src", kind: "av", tag: "source" });
    }
  }

  const fail = (slot: Slot, src: string, f: Omit<InlineMediaFailure, "src" | "name" | "element">): void => {
    const failure: InlineMediaFailure = { src, name: nameFor(slot.el, src), element: slot.tag, ...f };
    result.failed.push(failure);
    opts.onFail?.(failure);
    const makeHint = (): HTMLElement => opts.hint?.(failure) ?? slot.el.createSpan({ cls: "okit-media-missing", text: strings.notEmbedded(failure.name) });
    if (slot.tag === "poster") { slot.el.removeAttribute("poster"); return; }
    if (slot.tag === "source") {
      const owner = slot.el.parentElement;
      slot.el.remove();
      dead.add(slot.el);
      // Ein Medium ohne jede Quelle ist leer: es wird der Hinweis.
      if (owner !== null && !owner.getAttribute("src") && owner.querySelectorAll("source").length === 0) { replaceMedium(owner, makeHint()); dead.add(owner); }
      return;
    }
    replaceMedium(slot.el, makeHint());
    dead.add(slot.el);
  };

  for (const slot of slots) {
    if (dead.has(slot.el) || dead.has(slot.el.parentElement as HTMLElement)) continue;
    const src = slot.el.getAttribute(slot.attr);
    if (!src || /^data:/i.test(src)) continue;
    const got = await load(src);
    if (!got.ok) { fail(slot, src, { reason: got.reason, ...(got.error !== undefined ? { error: got.error } : {}) }); continue; }
    const { bytes, header } = got.loaded;
    const type = resolveMediaType(bytes, header, src, slot.kind);
    if (type === null || !fits(type, slot.kind)) { fail(slot, src, { reason: "wrong-type", bytes: bytes.length, ...(type !== null ? { mediaType: type } : {}) }); continue; }

    let value: string;
    let finalType = type;
    if (opts.registry !== undefined) {
      const ref = opts.registry.add({ data: bytes, mediaType: type, name: lastSegment(src) });
      value = ref.href;
      finalType = ref.mediaType;
      if (ref.duplicate) result.duplicates += 1; else result.bytesByType[finalType] = (result.bytesByType[finalType] ?? 0) + bytes.length;
    } else {
      if (opts.maxBytes !== undefined && bytes.length > opts.maxBytes) { fail(slot, src, { reason: "too-large", bytes: bytes.length, mediaType: type }); continue; }
      const hash = sha256Hex(bytes);
      const known = dataByHash.get(hash);
      if (known !== undefined) { value = known; result.duplicates += 1; }
      else {
        value = `data:${type};base64,${bytesToBase64(bytes)}`;
        dataByHash.set(hash, value);
        result.bytesByType[type] = (result.bytesByType[type] ?? 0) + bytes.length;
      }
    }
    slot.el.setAttribute(slot.attr, value);
    // Die Typangabe an einem `<source>` folgt dem Inhalt, nicht der Behauptung des Autors.
    if (slot.tag === "source" && slot.el.getAttribute("type") !== null) slot.el.setAttribute("type", finalType);
    result.inlined += 1;
  }
  return result;
}
