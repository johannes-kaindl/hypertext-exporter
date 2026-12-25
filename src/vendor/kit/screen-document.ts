// vendored from code-kit@0.148.1, src/ts/pure/screen-document.ts — do not hand-edit; re-vendor via tools/sync-kit.sh
// Origin: new in code-kit (Welle 36, h1c, order 9 of the hypertext-exporter plan, spec 10.8 and 12 layer 3). Measured 2026-11-19 before building:
//   * `print-document` (`buildPrintDocument`) is a PRINT document: no viewport, no `<title>`, no script, and its CSP is the caller's string. A screen page needs the
//     opposite on all three, and its CSP is derived from the page, so it is a second builder and not an option of the first (they share `html-escape`, nothing else).
//   * `csp` (`cspStandalonePage`) writes the policy from digests; `sha256` (`sha256Base64Utf8`, new with this order) writes the digest. This module is the place
//     where both are made from ONE string per block, which is the only way a digest and the bytes between the tags cannot drift apart.
//
// `buildScreenDocument({ title, lang, css, script, bodyHtml, … })` returns one stand-alone HTML file: charset, viewport, the Content-Security-Policy `<meta>` with the
// digests of exactly this style block and this script block, the title, the style, the body and the script. No clock, no random number, `\n` as the only line break:
// equal input gives equal bytes. Written once, in this order:
//   <!doctype html> / <html lang class> / <head> charset, viewport, CSP, title, <style> / </head> / <body class> body, <script> / </body> / </html>
//
// WHAT THE DIGEST COVERS. A CSP digest is the hash of the text between `<style>` and `</style>` (or the script tags), byte for byte, no tag, no trim. So the text is
// normalised FIRST (line breaks to `\n`), then hashed, then written: the hashed string and the written string are the same variable. Nothing is added inside
// the tags (no leading newline, no indentation).
//   * style: `</style` becomes `<\/style`, so nothing can close the element, and a NUL becomes U+FFFD (the browser does that before it hashes); every other `<` stays,
//     so `@media (width < 600px)` works (`safeStyle` in `print-document`); the digest is of the text as written.
//   * script: NOT changed. A script that holds `</script` (it would close the element and the browser would cut the program in two) or `<!--` (it moves the
//     parser into the "script data escaped" state, where the end tag can stop working) is REFUSED with an error value; rewriting a program to make it fit would change
//     what it does. A source that needs the text writes it as `<\/script` or `\x3C!--` itself.
//   * `bodyHtml` is the caller's trusted markup (the rendered note, already through the protective pass of order 11); it is not looked at here, and the CSP is the net:
//     with `script-src` naming one digest, a `<script>` in the body that is not that script does not run, and an `onclick=` attribute does not run either.
//   * `title` goes through `escapeHtmlText`, `lang`, `htmlClass` and `bodyClass` through `escapeHtmlAttr`.
//   * `headMeta` (ck40a, Welle 40, order 26 of the hypertext-exporter plan; before it hypertext-exporter cut its stamp lines into the finished string behind the first
//     `</title>`): a list of `{ name, content }` written as `<meta name="…" content="…">`, one line each, in the order of the list, between `<title>` and `<style>`.
//     `content` goes through `escapeHtmlAttr` (line breaks normalised to `\n`, which stays inside the quoted value). `name` is not escaped but CHECKED: it has to be a
//     letter followed by letters, digits, `.`, `_`, `:` or `-` (the shape of every real meta name); anything else (a quote, a bracket, a space, a line break, an empty
//     string) is refused with the error value `head-meta-name`, because a name that needs masking is a name that is not meant. The lines are not part of the CSP: the policy
//     covers the style and the script block only, so adding or changing a line leaves both digests as they were.
// An empty `css` writes no `<style>` element (and `style-src 'none'`), a missing or empty `script` writes no `<script>` element (and `script-src 'none'`).
// `style="…"` attributes of the body are allowed by the policy (`style-src-attr 'unsafe-inline'`), see `csp`.
//
// Measured in Chromium 153 (`npm run check:csp-chromium`): the script of the built document runs; the same file with ONE byte of the script changed does not.

import { cspStandalonePage } from "./csp";
import { escapeHtmlAttr, escapeHtmlText } from "./html-escape";
import { safeStyle } from "./print-document";
import { sha256Base64Utf8 } from "./sha256";

export interface ScreenDocumentInput {
  /** The text of `<title>` (escaped here). */
  title: string;
  /** The `lang` of `<html>` (escaped here). */
  lang: string;
  /** One style block; "" writes none. */
  css: string;
  /** The page's one script; omitted or "" writes none. It must not contain `</script` or `<!--` (see the header). */
  script?: string;
  /** Trusted markup for the `<body>`, written as it is (line breaks normalised). */
  bodyHtml: string;
  htmlClass?: string;
  bodyClass?: string;
  /** Where images and media may come from, see `cspStandalonePage`. Default `"data"`. */
  media?: "data" | "relative";
  /** Whether `css` carries its fonts as `data:` URLs, see `cspStandalonePage`. Default `"none"`. */
  fonts?: "none" | "data";
  /** Extra `<meta name content>` lines for the head, in this order, after `<title>`. Omitted or empty writes none. */
  headMeta?: readonly HeadMeta[];
}

export interface HeadMeta {
  /** The `name` of the `<meta>`; checked, not escaped: `^[A-Za-z][A-Za-z0-9._:-]*$`, else the error `head-meta-name`. */
  name: string;
  /** The `content` of the `<meta>`, escaped here. */
  content: string;
}

export type ScreenDocumentError = "script-end-tag" | "script-comment-open" | "head-meta-name";

export type ScreenDocumentResult =
  | {
      ok: true;
      /** The whole file. */
      html: string;
      /** The policy that is in the `<meta>`, unescaped. */
      csp: string;
      /** Digest of the style block as written, or null when there is none. */
      styleDigest: string | null;
      /** Digest of the script block as written, or null when there is none. */
      scriptDigest: string | null;
    }
  | { ok: false; error: ScreenDocumentError };

const LINE_BREAKS = /\r\n?/g;
const SCRIPT_END_TAG = /<\/script/i;
const SCRIPT_COMMENT_OPEN = /<!--/;
const META_NAME = /^[A-Za-z][A-Za-z0-9._:-]*$/;

function lf(text: string): string {
  return text.replace(LINE_BREAKS, "\n");
}

/** Build the stand-alone page; see the module header. Never throws; a script the page cannot carry is an error value. */
export function buildScreenDocument(input: ScreenDocumentInput): ScreenDocumentResult {
  const script = lf(typeof input.script === "string" ? input.script : "");
  if (SCRIPT_END_TAG.test(script)) return { ok: false, error: "script-end-tag" };
  if (SCRIPT_COMMENT_OPEN.test(script)) return { ok: false, error: "script-comment-open" };
  const metaRows: string[] = [];
  for (const row of input.headMeta ?? []) {
    const name: unknown = (row as Partial<HeadMeta> | null)?.name;
    if (typeof name !== "string" || !META_NAME.test(name)) return { ok: false, error: "head-meta-name" };
    metaRows.push(`<meta name="${name}" content="${escapeHtmlAttr(lf(typeof row.content === "string" ? row.content : ""))}">\n`);
  }
  const css = safeStyle(lf(typeof input.css === "string" ? input.css : ""));
  const body = lf(typeof input.bodyHtml === "string" ? input.bodyHtml : "");

  const styleDigest = css === "" ? null : sha256Base64Utf8(css);
  const scriptDigest = script === "" ? null : sha256Base64Utf8(script);
  const { csp } = cspStandalonePage({
    styleDigests: styleDigest === null ? [] : [styleDigest],
    scriptDigests: scriptDigest === null ? [] : [scriptDigest],
    ...(input.media === undefined ? {} : { media: input.media }),
    ...(input.fonts === undefined ? {} : { fonts: input.fonts }),
  });

  const htmlClass = input.htmlClass === undefined || input.htmlClass === "" ? "" : ` class="${escapeHtmlAttr(input.htmlClass)}"`;
  const bodyClass = input.bodyClass === undefined || input.bodyClass === "" ? "" : ` class="${escapeHtmlAttr(input.bodyClass)}"`;
  const html =
    "<!doctype html>\n" +
    `<html lang="${escapeHtmlAttr(input.lang)}"${htmlClass}>\n` +
    "<head>\n" +
    '<meta charset="utf-8">\n' +
    '<meta name="viewport" content="width=device-width, initial-scale=1">\n' +
    `<meta http-equiv="Content-Security-Policy" content="${escapeHtmlAttr(csp)}">\n` +
    `<title>${escapeHtmlText(input.title)}</title>\n` +
    metaRows.join("") +
    (css === "" ? "" : `<style>${css}</style>\n`) +
    "</head>\n" +
    `<body${bodyClass}>\n` +
    body +
    "\n" +
    (script === "" ? "" : `<script>${script}</script>\n`) +
    "</body>\n</html>\n";
  return { ok: true, html, csp, styleDigest, scriptDigest };
}
