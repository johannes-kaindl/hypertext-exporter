// vendored from code-kit@0.148.1, src/ts/web/export-guard.ts — do not hand-edit; re-vendor via tools/sync-kit.sh
import { decodeCssEscapes, parseCssDeclarations, readCssUrls, type CssDeclaration } from "./css-rules";
import { DEFAULT_MAX_ATTRIBUTES, trimUrlLikeBrowser } from "./safe-markdown";
import { domCall, domGet, nodeTypeOf, queryAll, tagOf, tooManyAttributes } from "./leave-tree";
import { linkScheme } from "./link-guard";
import { checkSvg, type SvgGuardOptions } from "./svg-guard";

/** Protective pass for an exported page: cuts what RUNS or NAVIGATES out of a DOM tree before it is serialized, and keeps what is shown
 *  (images, video, audio, inline SVG after `checkSvg`, `style` attributes). One pass over the tree, never a regex over HTML (CORE-DATA-04).
 *
 *  ── Why not `link-guard` (and `remote-resources`) ───────────────────────────────────────
 *  `link-guard` is built for a chat answer: it removes EVERY `<img>`, `<video>`, `<audio>`, `<source>` and `<style>` and every `<svg>` that is not a
 *  shape-only icon, strips `src`/`srcset` from the rest, and keeps only `http(s)`/`mailto` link targets. An export is the opposite: the pictures
 *  and the Mermaid diagrams ARE the content, and the page is opened from a file, where relative links stay. What both share is the knowledge
 *  of the carriers, so the tests here start from the carrier catalogue of `tests/link-guard.test.ts` (form `action`, `formaction`, `ping`,
 *  MathML `href`, `xlink:href`, `srcdoc`, `on*`) and `linkScheme` is reused as it is (it reads the scheme the way the URL parser does, and a
 *  little stricter: zero-width characters are skipped too, the safe side). Differences, each with its reason: (1) media stay, because they are
 *  the content; (2) an inline `<svg>` is not thinned to an icon but judged whole by `checkSvg` and REPLACED by the tree it returns, because a
 *  Mermaid diagram has `<style>`, markers, gradients and `url(#id)`, and the contract of `checkSvg` is "insert the checked tree, never the
 *  text"; (3) `data:` targets are decided by media type (raster image, audio, video stay; `text/html`, `image/svg+xml` and every other type go),
 *  not removed wholesale, because the exporter embeds images as `data:`; (4) no switch for `obsidian:` links: the page leaves Obsidian, an
 *  `obsidian://` link is a navigation of the reader's machine and is left to the exporter's link policy, not touched here.
 *
 *  ── The rules ───────────────────────────────────────────────────────────────────────────
 *  Elements removed with their subtree: `script`, `iframe`, `frame`, `frameset`, `object`, `embed`, `webview`, `applet`, `portal`, `fencedframe`,
 *  `form`, `base`, `bgsound`, `link`, and every `<meta>` with an `http-equiv` (not only `refresh`); also `noscript`, `xmp`, `noembed`, `noframes`, `plaintext`, whose content
 *  an HTML serializer writes UNESCAPED and a browser with scripting reads in another mode than the parser that built this tree (the classic
 *  re-parse break-out: `<noscript><p title="</noscript><script>…">`). A `<style>` whose text holds `</style` goes for the same reason. An
 *  inline `<svg>` outside another `<svg>` goes through `checkSvg`: ok → replaced by the checked tree; refused → removed and reported with the
 *  first problem. `<template>` content is entered.
 *  Attributes removed from every element: `on*` (any case, any namespace), `srcdoc`, `ping`. Attributes that name a URL (`href` in any
 *  namespace, `src`, `formaction`, `data`, `poster`, `background`, `codebase`, `cite`, `longdesc`, `manifest`, and each candidate of
 *  `srcset`): removed when the scheme is `javascript` or `vbscript`, or `data` with a media type that is not a raster image, audio or video.
 *  CSS is JUDGED by the PARSER OF THE BROWSER, not by an own splitter (CORE-DATA-04 (a), Welle 50): a `<style>` and a `style` attribute are put
 *  into an inert document (no load happens there, measured in Chrome, `@import` and `url()` included) and read through its CSSOM. Around it lies a
 *  structure-free TEXT NET that does not depend on any engine: a `url(` that is not `data:`, `src(`, `image-set(`, `image(`, `cross-fade(`,
 *  `attr(`, `expression(`, `-moz-binding`, or a backslash outside a string (a function name spelled with an escape); the same words are looked
 *  for once more with every escape decoded, because a quote inside a comment or a bad URL hides such a backslash. The net covers what Chromium
 *  drops as invalid and another engine reads.
 *  `style` attributes: untouched when the net (and, for a `position`, the parser) finds nothing. Otherwise the unsafe DECLARATIONS go and the
 *  others stay as written: `css-rules` only PROPOSES that cut, and the proposal is judged again as a whole by the net and the parser. A proposal
 *  that still trips (the splitter read another structure than the browser), one longer than {@link MAX_CSSOM_LENGTH}, or a runtime without a
 *  CSSOM removes the attribute whole, finding `style`.
 *  A `<style>` ELEMENT goes as a whole when the net trips on it, when its text (CSS escapes decoded) holds `@import` anywhere (a comment or a
 *  string too: the safe side), when the parser yields a rule that is an `@import` or whose serialization holds a load, or when the runtime gives no
 *  style sheet (the rewrite of a sheet is not worth its risk; the exporter writes its own styles after this pass). A comment that could end itself (`-->`, `--!>`, a start with
 *  `>`) goes. **An element with more than `maxAttributes` attributes (default 1 000; Welle 40) is cut with its subtree**, one finding
 *  `{ kind: "element", detail: "more than 1000 attributes" }`, without any of them being read (reading is quadratic in Chromium: 6 s for
 *  50 000; the count is asked with `attributes.length`, a `<template>` over the limit is not entered). An `<svg>` over the limit is cut the
 *  same way; an element inside an `<svg>` over `checkSvg`'s own limit makes `checkSvg` refuse the picture, as before. The attributes of
 *  `root` itself are never read.
 *
 *  ── Why `<link>` and `<meta http-equiv>` go (Welle 37, review of etappe 10, finding 1) ───
 *  A `<link rel="preconnect|dns-prefetch|prefetch|preload|modulepreload|stylesheet" href="http://elsewhere">` in the BODY opens a DNS lookup and a TCP
 *  connection from the finished page (measured in Chrome 158, also with the page's Content-Security-Policy: the CSP blocks the request, not the
 *  hint): whoever gets a note with that line into the set learns when and from which address the page is opened. An export has no use for a `<link>`
 *  in the body, the exporter writes its own head AFTER this pass, so the element goes whatever its `rel`. A `<meta http-equiv>` is a pseudo header
 *  (`refresh`, `set-cookie`, `content-security-policy`, `x-dns-prefetch-control`, `default-style`, `link`, …): a browser reads most of them
 *  only in the head, but which ones changes with the version, and the exporter writes the ones it wants itself, so every one goes, not only
 *  `refresh`. `<meta charset>`, `<meta name=…>` and `itemprop` stay (they do nothing in a body and a note may carry them).
 *
 *  ── DOM clobbering (finding 4) ──────────────────────────────────────────────────────────
 *  Measured in Chrome 158 (a page that appends each tag with `name` and with `id` and asks `window[x]` and `document[x]`): `name` makes a named property of
 *  `document` (and of `window`) on `img`, `form`, `embed`, `object`, `iframe` — and on nothing else (`a`, `area`, `input`, `map`, `button` do
 *  not; `<image>` is parsed as `img`); `id` makes one of `document` only on `object`, and of `window` on every element. `<img name="getElementById">`
 *  therefore replaces `document.getElementById` for every script of the page (the search script of the exporter stopped, silently). Four of the five
 *  carriers are removed with their subtree anyway; the `name` of the one that stays, `img`, goes (the attribute is obsolete there; a note
 *  has no use for it). `id` stays: a jump mark needs it, and a window property made by an `id` never replaces an own property or a declared global of
 *  the page (`document`, `location`, `fetch` stay what they are), it only answers an identifier that no script declared. The scripts of the exported page are
 *  the exporter's own, they declare what they use and read the document through the prototype; a script that reads an undeclared global would
 *  be the bug, and `name` on a carrier cannot reach it any more.
 *
 *  **A form covers its own properties (Welle 46).** `<form><input name="localName">` makes `form.localName` the input, and `name="remove"` takes `remove()`
 *  away: up to 0.121.0 the pass threw on such a form and everything behind it stayed unread (measured in Chrome, cases `clobber-form-…` of the Chromium
 *  run: the `onerror` behind the form ran). Every read of a node that can be a form (or `root`, or a document) therefore goes through `domGet` /
 *  `domCall` of `web/leave-tree`, which asks the prototype.
 *
 *  ── The tree after the pass is re-read until it is stable (finding 2, mutation XSS) ─────
 *  A tree that is serialized and parsed again can come back as another tree: the classic form is `<math><mtext><table><mglyph><style><img src=x
 *  onerror=…>` (DOMPurify 2.0.0): in the parsed tree the `<style>` is an HTML element with a text child that holds the `<img>`, after the
 *  serializer wrote it and the browser parsed it again `<mglyph>` is MathML, the `<style>` below it is MathML too, and the `<img>` is a real element
 *  with its handler (same with `malignmark`, with `<svg></p><style>`, with `<form><math><mtext></form><form><mglyph><style>`). No rule on the tree
 *  sees that, because the tree it sees is the wrong one. So, after the rules, `guardExportTree` serializes the children of `root`, parses
 *  that string in a new inert document (`DOMParser`, a `<body>` context), runs the rules on the NEW tree and serializes it: the string of the first and
 *  of the second round are equal and the second round found nothing = a fixed point, the tree is what any later parse of its serialization gives
 *  and the rules have looked at that one. If not, the tree changed by being read again: that is a finding (`kind: "reparse"`, the first one of the
 *  round), `root` gets the protected tree of the NEW round, and the loop goes on. After `MAX_REPARSE_ROUNDS` (3) rounds without a fixed point
 *  each DIRECT CHILD of `root` is settled alone (same rounds), a child that does not settle is removed (finding), and the joined rest is verified by
 *  the same rounds again as a whole (Welle 50). Only if THAT fails, all children of `root` are removed and a finding says so. The acceptance rule
 *  is the same on both ways (a fixed point with no findings), so the retry cannot let more through; it only keeps the harmless siblings of a hostile
 *  part. Measured in Chrome (`npm run check:export-guard-chromium`, chains of nested `<math><mtext><table><mglyph><style><img onerror>` forms):
 *  up to five nested forms settle whole in the retry (it gives a child rounds of its own), six and more cost their direct child and nothing else.
 *  After more than 100 such children the root is emptied without looking at the rest (bounded work).
 *  The granularity is the direct child: a hostile part deep inside one wrapper takes the wrapper. A consumer reports a `reparse` finding as an error
 *  with the note's path, never silently. Contract for the caller: the tree
 *  it holds after the call is protected AND stable under one more serialize/parse; it may differ from the tree it passed in (not only by what was
 *  cut) when a `reparse` finding is in the list, so keep no node references into it from before the call. A normal note gives no `reparse` finding
 *  (the positive list of the Chromium run checks that, Mermaid SVG included); one that does is hostile or cannot be exported faithfully.
 *  `root` is read as a flow-content container (`div`, `main`, a `DocumentFragment`, a `<template>` content); a `Document` is judged whole by the
 *  rules and has its `<body>` re-read. The tree is read at most three more times, so the work stays linear.
 *
 *  ── Click traps (finding 3) ─────────────────────────────────────────────────────────────
 *  `style-src-attr 'unsafe-inline'` lets a note lay a transparent link over the whole page: `<a href="http://elsewhere" style="position:fixed;inset:0;
 *  z-index:2147483647;opacity:0">` catches every click, also on the table of contents and the search field. Default (`fixedPosition: "remove"`): a
 *  `style` attribute loses its `position` declaration unless the value is `static`, `relative`, `absolute` or a CSS-wide keyword (so `fixed`, `sticky`,
 *  `-webkit-sticky` and a `var()` or an escape that could spell them go; judged by the CSSOM AND by a loose text net over every `position:` in the
 *  decoded text, comments stripped and not, because a value Chromium drops as invalid may be valid in another engine). An export has no
 *  fixed element. Measured for Mermaid 11.16.0 (its bundle): it writes `position` into a `style` attribute only as `absolute` (once, `.style("position", "absolute")`;
 *  the one `fixed` in it is the SVG ATTRIBUTE `position="fixed"` on a gantt `foreignObject`, which CSS does not read, and `checkSvg` refuses a `foreignObject` anyway). Not measured: MathJax and
 *  the DOM that Obsidian renders (both are in the consumer's fixtures, which it measures; the Chromium run keeps a `position: relative` and a Mermaid-like SVG in its positive list). `"keep"` leaves the attribute alone. **A `<style>` element** that sets such a position in any rule goes as a whole, in an inline `<svg>` too (its sheet styles the whole page): text net and CSSOM
 *  (`<style>.f{position:fixed;inset:0;opacity:0}</style>` with `<a class="f">` passed before, review Welle 50, H1). Not covered, and
 *  not claimable: `position: absolute` and `relative` with an offset, a negative margin, a transform or a huge box can cover the page too; the page that
 *  embeds the note needs `contain: paint` (or a transform) on the container of the note so that nothing of it paints or positions outside. This option is
 *  the cheap first net, the container is the second. **The container does not reach the TOP LAYER** (review round 2): a `<button popovertarget="p">` with a `<div popover id="p">`, or a
 *  `<button commandfor="d" command="show-modal">` with a `<dialog id="d">`, holds the same invisible link over the whole page after ONE click on the bait, in the top layer, where
 *  `contain: paint` does not apply, so the next click anywhere leaves the page (measured in Chrome 158, also with the page's CSP). The attributes `popover`, `popovertarget`,
 *  `popovertargetaction`, `commandfor`, `command`, `interestfor` and `interesttarget` are therefore removed from every element, in every spelling (the local name is read lower-cased,
 *  a `setAttributeNS(null, "POPOVER", …)` too); a note has no use for them. The other ways into the top layer need a script (`showModal()`, `showPopover()`, `requestFullscreen()`) or are the
 *  browser's own UI (a `<select>` list, a date or colour picker, the controls of a `<video>`); a `<dialog open>` is not in the top layer, but its UA style is `position: absolute`, which this pass
 *  does not touch: the `contain: paint` of the container holds it (the consumer's duty, above).
 *
 *  ── Limits ──────────────────────────────────────────────────────────────────────────────
 *  (1) The tree must be INERT (a `DOMParser` document or a `<template>` content, not attached to a window): a frame or script in a live
 *  document starts its work before this pass runs, and a frame leaves a live tree only later (`web/leave-tree`). (2) It judges the tree and then the
 *  tree that its serialization gives (above), in the parser of the RUNTIME it runs in: a parser that reads a string differently from the browser
 *  of the reader (happy-dom against Chromium, Chromium against Safari) leaves a gap the Chromium run measures only for Chromium; the Content-Security-Policy of
 *  the page (`pure/csp`, script digests) is the second line, this pass is the first. (3) Remote LOADS (`<img src="https://…">`; `url(https://…)` in a
 *  `<style>` is cut, in a `style` attribute too, but `<img>` is not): that is `remote-resources` and the exporter's choice; the `<link>` hints
 *  are cut here, because they are not a load the CSP can stop. (4) `<a href>` to an `http:` page, a relative file or `#fragment` stays: a link is not code. */

export type ExportGuardKind = "element" | "attribute" | "declaration" | "svg" | "comment" | "reparse";

export interface ExportGuardFinding {
  kind: ExportGuardKind;
  /** The element the finding sits on (lower-case local name). */
  element: string;
  /** The attribute or CSS property, when the finding is one. */
  name?: string;
  /** Why, in a few words. */
  detail: string;
}

export interface ExportGuardOptions {
  /** Passed to `checkSvg` for every inline `<svg>`. */
  svg?: SvgGuardOptions;
  /** An element with more attributes than this is cut with its subtree without being read (reading them is quadratic in Chromium), with
   *  one finding of kind `element`. Default {@link DEFAULT_MAX_ATTRIBUTES} (1 000); `Infinity` switches the check off. */
  maxAttributes?: number | undefined;
  /** What happens to a `position` declaration of a `style` attribute that is not `static`, `relative`, `absolute` or a CSS-wide keyword (`fixed`, `sticky`, …;
   *  the click trap of the module header). Default `"remove"`: the declaration goes, its neighbours stay. `"keep"` leaves it. */
  fixedPosition?: "remove" | "keep" | undefined;
}

/** Rounds of serialize, parse, protect, after which a tree that is still changing is settled child by child (and emptied if that fails). */
export const MAX_REPARSE_ROUNDS = 3;
/** Direct children that may fail to settle before the per-child pass gives up and empties the root. */
const MAX_UNSETTLED_CHILDREN = 100;
/** The CSSOM is not asked about a longer `style` text (Chromium parses many custom properties quadratically): a suspicious one is removed whole. */
export const MAX_CSSOM_LENGTH = 20_000;

const REMOVED_ELEMENTS: ReadonlySet<string> = new Set([
  "script", "iframe", "frame", "frameset", "object", "embed", "webview", "applet", "portal", "fencedframe", "form", "base", "bgsound",
  "noscript", "xmp", "noembed", "noframes", "plaintext", "link",
]);
/** Elements whose `name` makes a property of `document` and `window` (measured in Chrome 158, see the header). Those that are in `REMOVED_ELEMENTS` never reach the attribute pass. */
const NAMED_ACCESS_CARRIERS: ReadonlySet<string> = new Set(["img", "form", "embed", "object", "iframe", "applet", "frame", "frameset"]);
const SAFE_POSITIONS: ReadonlySet<string> = new Set(["static", "relative", "absolute", "inherit", "initial", "unset", "revert", "revert-layer"]);
const URL_ATTRIBUTES: ReadonlySet<string> = new Set(["href", "src", "formaction", "data", "poster", "background", "codebase", "cite", "longdesc", "manifest"]);
/** The attributes that put an element into the TOP LAYER (or let a click do it) without a script: `popover` + `popovertarget`/`popovertargetaction`, the invoker `commandfor` + `command`
 *  (`show-modal`, `show-popover`, …), and `interestfor`/`interesttarget` (the interest invoker). See the module header, "Click traps". */
const TOP_LAYER_ATTRIBUTES: ReadonlySet<string> = new Set(["popover", "popovertarget", "popovertargetaction", "commandfor", "command", "interestfor", "interesttarget"]);
const ALWAYS_REMOVED_ATTRIBUTES: ReadonlySet<string> = new Set(["srcdoc", "ping"]);
const SAFE_DATA_TYPE = /^(?:image\/(?:png|jpe?g|gif|webp|avif|bmp|x-icon|vnd\.microsoft\.icon)|audio\/[a-z0-9.+-]+|video\/[a-z0-9.+-]+)$/;
const RISKY_FUNCTION = /src\(|image-set\(|image\(|cross-fade\(|attr\(|expression\(|-moz-binding/i;
const SVG_NS = "http://www.w3.org/2000/svg";
const MATHML_NS = "http://www.w3.org/1998/Math/MathML";

/** HTML and CSS white space, and nothing else: space, tab, LF, FF, CR. JS `trim()` and `\s` also strip NBSP, U+FEFF, U+1680, U+2000..200A, U+2028/2029, U+202F, U+205F, U+3000 and VT, which a browser reads as
 *  characters of a token. For a judgement that LETS something stay (an allow list: media type, `position` value) the guard reads what the browser reads, so such a character is part
 *  of the token and the token is not on the list. Where a wider strip can only drop more it stays as it is: the property NAME compared with a deny list, the srcset candidates (a deny list: a candidate
 *  that starts with NBSP and `javascript:` is cut, a browser would read it as a relative path), `linkScheme`. */
function trimAsciiSpace(s: string): string {
  let start = 0;
  let end = s.length;
  const white = (c: number): boolean => c === 0x20 || c === 0x09 || c === 0x0a || c === 0x0c || c === 0x0d;
  while (start < end && white(s.charCodeAt(start))) start++;
  while (end > start && white(s.charCodeAt(end - 1))) end--;
  return s.slice(start, end);
}
/** ASCII letters lower-cased and nothing else: `toLowerCase()` turns the Kelvin sign (U+212A) into `k`, which a browser keeps as another character. */
function lowerAscii(s: string): string {
  return s.replace(/[A-Z]+/g, (m) => m.toLowerCase());
}

/** Is this URL value one that may stay on an element? `javascript:` and `vbscript:` never; `data:` only for a raster image, audio or video. */
export function isSafeExportTarget(value: string): boolean {
  const scheme = linkScheme(value);
  if (scheme === null) return true;
  if (scheme === "javascript" || scheme === "vbscript") return false;
  if (scheme !== "data") return true;
  const clean = trimUrlLikeBrowser(value);
  const body = clean.slice(clean.indexOf(":") + 1);
  const comma = body.indexOf(",");
  const type = (comma < 0 ? body : body.slice(0, comma)).split(";")[0] ?? "";
  return SAFE_DATA_TYPE.test(lowerAscii(trimAsciiSpace(type)));
}

/** The text net: a `url(` that is not `data:`, a loading function, or a function name hidden behind an escape. No structure is read.
 *  The last arm reads the text with every escape decoded: `obscured` follows quotes without knowing comments or bad-URL tokens, so a
 *  quote there hides `u\\72l(` from it, and a custom property or `var()` fallback reaches the parser's serialization undecoded. */
function loadsOrHides(css: string): boolean {
  const { calls, obscured } = readCssUrls(css);
  return obscured || loads(css, calls) || (css.includes("\\") && loads(decodeCssEscapes(css)));
}

function loads(css: string, calls = readCssUrls(css).calls): boolean {
  return RISKY_FUNCTION.test(css) || !calls.every((c) => /^data:/i.test(c.value));
}

const SAFE_POSITION_VALUE = (value: string): boolean => SAFE_POSITIONS.has(lowerAscii(trimAsciiSpace(value.replace(/![^;]*$/, ""))));

/** Text net for the click trap: any `position:` (escapes decoded, comments stripped and not) with a value that is not on the allow list. */
function positionInText(css: string): boolean {
  for (const text of [css, css.replace(/\/\*[\s\S]*?(\*\/|$)/g, " ")]) {
    for (const m of decodeCssEscapes(text).matchAll(/(^|[^-\w])position\s*:([^;{}]*)/gi)) if (!SAFE_POSITION_VALUE(m[2] ?? "")) return true;
  }
  return false;
}

/** The same net over a whole style sheet: there `position:` can also open a selector (`.position:hover{`), so a match that runs into a `{` is no declaration. */
function positionInSheetText(css: string): boolean {
  // the third reading keeps strings whole, so that a `/*` inside one does not swallow the comment a declaration hides behind
  const outsideStrings = css.replace(/("(?:\\[\s\S]|[^"\\\n])*"?|'(?:\\[\s\S]|[^'\\\n])*'?)|\/\*[\s\S]*?(\*\/|$)/g, (_m, str: string | undefined) => str ?? " ");
  for (const text of [css, css.replace(/\/\*[\s\S]*?(\*\/|$)/g, " "), outsideStrings]) {
    const decoded = decodeCssEscapes(text);
    for (const m of decoded.matchAll(/(^|[^-\w])position\s*:([^;{}]*)/gi)) if (decoded[m.index + m[0].length] !== "{" && !SAFE_POSITION_VALUE(m[2] ?? "")) return true;
  }
  return false;
}

/** The inert document whose CSSOM reads CSS: not attached to a window, so nothing loads (measured in Chrome 158, `@import` and `url()` included). */
function cssDocument(): Document {
  // the two elements the CSSOM is asked through come with the parse: a `createElement` in a vendored file is a store warning (`no-forbidden-elements`)
  return new DOMParser().parseFromString("<!doctype html><html><head><style></style></head><body><p></p></body></html>", "text/html");
}

/** A `position` declaration (as `css-rules` cuts it) that could lift an element out of its place over the page. */
function isPositionTrap(d: CssDeclaration): boolean {
  return decodeCssEscapes(d.name).trim().toLowerCase() === "position" && !SAFE_POSITIONS.has(lowerAscii(trimAsciiSpace(d.value)));
}

/** Does the browser's reading of a `style` text hold a load or (with `trap`) a position that is not on the allow list? Fail-closed without a CSSOM. */
function unsafeToParser(doc: () => Document, value: string, trap: boolean): boolean {
  if (value.length > MAX_CSSOM_LENGTH) return true;
  const probe = doc().querySelector("p");
  if (probe === null) return true;
  probe.setAttribute("style", value);
  const style = (probe as Partial<HTMLElement>).style;
  if (style === undefined) return true;
  const position = style.getPropertyValue("position");
  return loads(style.cssText) || (trap && position !== "" && !SAFE_POSITION_VALUE(position));
}

/** The new text of a `style` attribute (`""`: remove it) and what was removed, or `null` when it may stay as written. See the module header. */
function cleanStyleAttribute(doc: () => Document, value: string, trap: boolean): { text: string; dropped: { name: string; trap: boolean }[] } | null {
  const net = (text: string): boolean => loadsOrHides(text) || (trap && positionInText(text));
  // the parser is asked only where it can add something: a text without the word `position` (escapes decoded) that passes the net holds nothing
  if (!net(value) && !(trap && /position/i.test(decodeCssEscapes(value)) && unsafeToParser(doc, value, trap))) return null;
  const all = parseCssDeclarations(value);
  const gone = new Set(all.filter((d) => (trap && isPositionTrap(d)) || loadsOrHides(d.value)));   // a Set: `includes` made 8 MB of dropped declarations take 39 s
  const text = all.filter((d) => !gone.has(d)).map((d) => `${d.rawName}: ${d.value}${d.important ? " !important" : ""}`).join("; ");
  if (gone.size === 0 || (text !== "" && (net(text) || unsafeToParser(doc, text, trap)))) return { text: "", dropped: [{ name: "style", trap: false }] };
  return { text, dropped: [...gone].map((d) => ({ name: d.name, trap: trap && isPositionTrap(d) })) };
}

/** Does a `<style>` text set a position that is not on the allow list? The text net AND the CSSOM of every rule, nested ones included (a comment in the
 *  declaration hides it from the net, an engine that drops `-webkit-sticky` hides it from the CSSOM). Fail-closed without a CSSOM. */
function sheetSetsPosition(doc: () => Document, css: string): boolean {
  if (!/position/i.test(decodeCssEscapes(css))) return false;
  if (positionInSheetText(css)) return true;
  const element = doc().querySelector("style");
  if (element === null) return true;
  element.textContent = css;
  const top = (element as Partial<HTMLStyleElement>).sheet?.cssRules;
  if (top === undefined) return true;
  const open: CSSRuleList[] = [top];
  for (let rules = open.pop(); rules !== undefined; rules = open.pop()) {
    for (const rule of Array.from(rules) as Array<CSSRule & { style?: CSSStyleDeclaration; cssRules?: CSSRuleList }>) {
      const value = rule.style?.getPropertyValue("position") ?? "";
      if (value !== "" && !SAFE_POSITION_VALUE(value)) return true;
      if (rule.cssRules !== undefined) open.push(rule.cssRules);
    }
  }
  return false;
}

function styleElementIsSafe(doc: () => Document, css: string): boolean {
  if (css.toLowerCase().includes("</style")) return false;
  if (loadsOrHides(css) || /@import/i.test(decodeCssEscapes(css))) return false;
  const element = doc().querySelector("style");
  if (element === null) return false;
  element.textContent = css;
  const rules = (element as Partial<HTMLStyleElement>).sheet?.cssRules;
  return rules !== undefined && Array.from(rules).every((rule) => !/^@import/i.test(rule.cssText) && !loads(rule.cssText));
}

function candidates(srcset: string): string[] {
  // A deny-list judgement (`isSafeExportTarget` drops script and non-media targets): the wider JS strip and `\s` split can only find MORE, so `\u00a0javascript:x`
  // is cut here although a browser reads it as a relative URL (measured in the test: the one place where reading like the browser would LET MORE through).
  return srcset.split(",").map((c) => c.trim().split(/\s+/)[0] ?? "").filter((c) => c !== "");
}

/** An `<svg>` that is the root of an inline drawing. One inside another is cut or replaced together with its ancestor, which comes first in document order. */
function inlineSvgOutsideSvg(el: Element): boolean {
  return el.localName === "svg" && el.namespaceURI === SVG_NS;
}

function unsafeComment(data: string): boolean {
  return data.includes("--") || data.startsWith(">") || data.startsWith("->") || data.endsWith("-");
}

/** Cuts the active content out of `root` in place, re-reads the result until it is stable, and returns what it cut. See the module header for the
 *  rules, the contract of the re-read and the limits. */
export function guardExportTree(root: ParentNode, options: ExportGuardOptions = {}): ExportGuardFinding[] {
  const findings = protect(root, options);
  const target = nodeTypeOf(root) === 9 ? domGet<HTMLElement | null>(root, "body") : root; // a Document: its <body> is re-read
  if (target !== null) settle(target, options, findings);
  return findings;
}

/** The children of `root` as a string: the serialization a page would carry, and the one `guardExportTree` compares between two rounds.
 *  An `Element` (or a `ShadowRoot`) gives its `innerHTML`. A `DocumentFragment` has none; up to 0.94.0 copies of its children went into a `<div>`
 *  from `root.ownerDocument.createElement` and that holder's `innerHTML` was read, which is a store warning (`prefer-create-el`) at every carrier
 *  that vendors this file. The way without it follows the KIND OF DOCUMENT the fragment belongs to, as that holder did:
 *  - an HTML document (`ownerDocument.contentType` is `text/html`; measured in Chrome 158 for the live document, a template's content, `DOMParser`
 *    and `createHTMLDocument`; every other document is an XML document): the children are serialized one by one, character for character as the
 *    holder's HTML serialization gave them. An element gives its `outerHTML` (serialized in its own document: a `<noscript>` writes its text raw
 *    only in a document with scripting, so no holder in another document would do); a text child of the fragment is escaped (`&`, U+00A0, `<`,
 *    `>`: its parent is never a raw-text element); a comment is `<!--data-->`, a processing instruction `<?target data?>` (Chromium's form).
 *    A CDATA section (only an adopted one: an HTML document cannot create it) is written RAW as `<![CDATA[data]]>`, where 0.94.0 escaped it as
 *    text: an XML serialization of the same tree writes it raw and its payload becomes an element on the HTML read, so the pass must see that
 *    payload (stricter than 0.94.0, op39 review of Welle 39).
 *  - an XML document (`application/xml`, `application/xhtml+xml`, `image/svg+xml`, …): the XML serialization, as the holder gave it there (CDATA and
 *    NBSP raw, empty elements as `<x/>`). The children are imported into a `<div>` of an inert document parsed for it, in the namespace the
 *    holder had (XHTML for `application/xhtml+xml`, none otherwise), and that element's `innerHTML` is read; nothing is created in `root`'s
 *    document. Like 0.94.0 the read throws when the children are not well-formed XML.
 *  A node type a fragment cannot hold throws (fail-closed). The equality with 0.94.0 is measured by `scripts/export-guard-serialize-chromium.mjs`
 *  (real Chromium, HTML and XML class) and `tests/export-guard-serialize.test.ts`. */
export function serializeChildren(root: ParentNode): string {
  if (domGet(root, "innerHTML") !== undefined) return domGet<string>(root, "innerHTML");
  const doc = domGet<Document | null>(root, "ownerDocument");
  const type = doc === null ? "text/html" : domGet<string>(doc, "contentType");
  if (type !== "text/html") return serializeXmlChildren(root, type === "application/xhtml+xml");
  let html = "";
  for (const child of Array.from(domGet<ArrayLike<ChildNode>>(root, "childNodes"))) html += serializeChild(child);
  return html;
}

const XHTML_NS = "http://www.w3.org/1999/xhtml";

/** The XML serialization of the children of `root`, as the `innerHTML` of a holder in the namespace an XML document's `createElement` gives. */
function serializeXmlChildren(root: ParentNode, xhtml: boolean): string {
  const holder = new DOMParser().parseFromString(xhtml ? `<div xmlns="${XHTML_NS}"/>` : "<div/>", "application/xml").documentElement;
  for (const child of Array.from(domGet<ArrayLike<ChildNode>>(root, "childNodes"))) holder.appendChild(holder.ownerDocument.importNode(child, true));
  return holder.innerHTML;
}

function serializeChild(node: ChildNode): string {
  const nodeType = nodeTypeOf(node);
  switch (nodeType) {
    case 1: // element
      return domGet<string>(node, "outerHTML");
    case 3: // text
      return escapeHtmlText((node as CharacterData).data);
    case 4: // CDATA section, adopted from an XML document: raw, as an XML serialization would write it (see above)
      return `<![CDATA[${(node as CharacterData).data}]]>`;
    case 7: // processing instruction: `<?target data?>` as Chromium writes it (measured, Chrome 158); the spec text ends it with `>` alone
      return `<?${(node as ProcessingInstruction).target} ${(node as ProcessingInstruction).data}?>`;
    case 8: // comment
      return `<!--${(node as Comment).data}-->`;
    default: // a fragment holds no document, doctype or attribute (HierarchyRequestError); anything else must not vanish silently
      throw new Error(`export-guard: a node of type ${String(nodeType)} in a fragment has no serialization`);
  }
}

/** "Escaping a string" of the HTML serialization algorithm, not in attribute mode. */
function escapeHtmlText(s: string): string {
  return s.replace(/[&\u00a0<>]/g, (c) => (c === "&" ? "&amp;" : c === "<" ? "&lt;" : c === ">" ? "&gt;" : "&nbsp;"));
}

/** The `<body>` of an inert document parsed from `html`: what a browser makes of the string. */
function reparse(html: string): HTMLElement {
  return new DOMParser().parseFromString(`<!doctype html><body>${html}`, "text/html").body;
}

function replaceChildrenWith(root: ParentNode, from: ParentNode): void {
  const doc = domGet<Document>(root, "ownerDocument");
  const kids = Array.from(domGet<ArrayLike<ChildNode>>(from, "childNodes")).map((n) => domCall<Node>(doc, "importNode", n, true));
  emptyOut(root);
  for (const kid of kids) domCall(root, "appendChild", kid);
}

function emptyOut(root: ParentNode): void {
  for (let first = domGet<Node | null>(root, "firstChild"); first !== null; first = domGet<Node | null>(root, "firstChild")) domCall(root, "removeChild", first);
}

/** Serialize, parse, protect, serialize, until two rounds give the same string and the second found nothing (see the module header). */
function settle(root: ParentNode, options: ExportGuardOptions, findings: ExportGuardFinding[]): void {
  if (reachFixedPoint(root, options, findings)) return;
  if (dropUnsettledChildren(root, options, findings) && reachFixedPoint(root, options, findings)) return;
  emptyOut(root);
  findings.push({ kind: "reparse", element: "#tree", detail: `the tree did not settle in ${String(MAX_REPARSE_ROUNDS)} rounds: everything was removed` });
}

/** `MAX_REPARSE_ROUNDS` rounds over `root`; `true` when a fixed point without findings was reached. `root` holds the tree of the last round. */
function reachFixedPoint(root: ParentNode, options: ExportGuardOptions, findings: ExportGuardFinding[]): boolean {
  let current = serializeChildren(root);
  for (let round = 1; round <= MAX_REPARSE_ROUNDS; round++) {
    const body = reparse(current);
    const again = protect(body, options);
    const next = serializeChildren(body);
    if (again.length === 0 && next === current) return true;
    findings.push({ kind: "reparse", element: "#tree", detail: `the tree changed when its serialization was read again (round ${String(round)})` }, ...again);
    replaceChildrenWith(root, body);
    current = next;
  }
  return false;
}

/** Settles every direct child of `root` alone and removes the ones that do not settle; the caller verifies the joined rest again.
 *  `false` when more than `MAX_UNSETTLED_CHILDREN` did not settle: each costs its rounds, so the work stops there and the root goes. */
function dropUnsettledChildren(root: ParentNode, options: ExportGuardOptions, findings: ExportGuardFinding[]): boolean {
  let unsettled = 0;
  const kept = reparse("");
  for (const child of Array.from(domGet<ArrayLike<ChildNode>>(root, "childNodes"))) {
    const holder = reparse("");
    holder.appendChild(holder.ownerDocument.importNode(child, true));
    if (reachFixedPoint(holder, options, findings)) {
      for (const node of Array.from(holder.childNodes)) kept.appendChild(kept.ownerDocument.importNode(node, true));
    } else {
      findings.push({ kind: "reparse", element: nodeTypeOf(child) === 1 ? tagOf(child as Element) : "#tree", detail: `a part did not settle in ${String(MAX_REPARSE_ROUNDS)} rounds and was removed` });
      if (++unsettled > MAX_UNSETTLED_CHILDREN) return false;
    }
  }
  replaceChildrenWith(root, kept);
  return true;
}

/** One pass of the rules over `root`. */
function protect(root: ParentNode, options: ExportGuardOptions): ExportGuardFinding[] {
  const trap = options.fixedPosition !== "keep";
  const maxAttributes = options.maxAttributes ?? DEFAULT_MAX_ATTRIBUTES;
  const findings: ExportGuardFinding[] = [];
  let inert: Document | undefined;
  const css = (): Document => (inert ??= cssDocument());
  const roots: ParentNode[] = [root];
  for (let scope = roots.pop(); scope !== undefined; scope = roots.pop()) {
    for (const el of queryAll(scope, "*")) {
      if (!domCall<boolean>(scope, "contains", el)) continue; // cut together with an ancestor, or replaced
      const name = tagOf(el);
      if (tooManyAttributes(el, maxAttributes)) { cut(el, name, `more than ${String(maxAttributes)} attributes`); continue; }   // before ANY attribute is read
      const content = name === "template" ? domGet<DocumentFragment | undefined>(el, "content") : undefined;
      if (content !== undefined) roots.push(content);
      if (REMOVED_ELEMENTS.has(name)) { cut(el, name, "active element"); continue; }
      if (name === "meta" && el.hasAttribute("http-equiv")) { cut(el, name, trimUrlLikeBrowser(el.getAttribute("http-equiv") ?? "").toLowerCase() === "refresh" ? "meta refresh" : "meta http-equiv (a pseudo header)"); continue; }
      if (name === "style" && el.namespaceURI !== SVG_NS && !styleElementIsSafe(css, el.textContent ?? "")) { cut(el, name, "style element with a load, an import or a break-out"); continue; }
      if (name === "style" && trap && sheetSetsPosition(css, el.textContent ?? "")) { cut(el, name, "style element with a position that can lay an element over the page (click trap)"); continue; }
      if (inlineSvgOutsideSvg(el)) {
        const checked = checkSvg(new XMLSerializer().serializeToString(el), options.svg);
        // An Element always has its document: no fallback to the global one (a consumer's store lint, obsidianmd/prefer-active-doc, flags it).
        if (checked.ok) {
          const checkedSvg = domCall<SVGSVGElement>(el.ownerDocument, "importNode", checked.svg, true);
          el.replaceWith(checkedSvg);
          // a `<style>` inside a drawing styles the whole document, the elements around the drawing included
          if (trap) for (const sheet of Array.from(checkedSvg.querySelectorAll("style"))) if (sheetSetsPosition(css, sheet.textContent ?? "")) cut(sheet, "style", "style element with a position that can lay an element over the page (click trap)");
          if (trap) for (const inner of [checkedSvg, ...Array.from(checkedSvg.querySelectorAll("[style]"))]) cleanStyle(inner, inner.localName.toLowerCase());
        }
        else cut(el, "svg", `refused by checkSvg: ${checked.problems[0]?.code ?? "unknown"} ${checked.problems[0]?.detail ?? ""}`.trim(), "svg");
        continue;
      }
      for (const attr of Array.from(el.attributes)) {
        const attrName = attr.name.toLowerCase();
        const local = attr.localName.toLowerCase();
        if (local.startsWith("on") || ALWAYS_REMOVED_ATTRIBUTES.has(local)) { drop(el, attr, name, local.startsWith("on") ? "event handler" : "loads or navigates"); continue; }
        if (TOP_LAYER_ATTRIBUTES.has(local)) { drop(el, attr, name, "puts an element into the top layer (click trap)"); continue; }
        if (attrName === "style") { cleanStyle(el, name); continue; }
        if (local === "name" && NAMED_ACCESS_CARRIERS.has(name) && el.namespaceURI !== SVG_NS && el.namespaceURI !== MATHML_NS) { drop(el, attr, name, "names a property of document and window (DOM clobbering)"); continue; }
        if (URL_ATTRIBUTES.has(local) && !isSafeExportTarget(attr.value)) { drop(el, attr, name, "script or non-media data target"); continue; }
        if (local === "srcset" && !candidates(attr.value).every(isSafeExportTarget)) drop(el, attr, name, "script or non-media data target");
      }
    }
    const walker = domGet<Document | null>(scope, "ownerDocument") ?? (scope as Document);
    if (typeof domGet(walker, "createTreeWalker") === "function") {
      const tw = domCall<TreeWalker>(walker, "createTreeWalker", scope, 128); // 128 = NodeFilter.SHOW_COMMENT
      const comments: Comment[] = [];
      for (let n = tw.nextNode(); n !== null; n = tw.nextNode()) comments.push(n as Comment);
      for (const c of comments) if (unsafeComment(c.data)) { c.remove(); findings.push({ kind: "comment", element: "#comment", detail: "comment that can end itself" }); }
    }
  }
  return findings;

  function cleanStyle(el: Element, name: string): void {
    const attr = el.getAttributeNode("style");
    if (attr === null) return;
    const cleaned = cleanStyleAttribute(css, attr.value, trap);
    if (cleaned === null) return;
    for (const d of cleaned.dropped) findings.push({ kind: "declaration", element: name, name: d.name, detail: d.trap ? "position that can lay the element over the page (click trap)" : "url, loading function or escaped function name" });
    // by node, not by name: `removeAttribute("ONCLICK")` lower-cases the name in an HTML document and misses an attribute that `setAttributeNS(null, "ONCLICK", …)` made
    if (cleaned.text === "") el.removeAttributeNode(attr); else attr.value = cleaned.text;
  }
  function cut(el: Element, name: string, detail: string, kind: ExportGuardKind = "element"): void {
    findings.push({ kind, element: name, detail });
    domCall(el, "remove");
  }
  function drop(el: Element, attr: Attr, name: string, detail: string): void {
    findings.push({ kind: "attribute", element: name, name: attr.name.toLowerCase(), detail });
    el.removeAttributeNode(attr);
  }
}
