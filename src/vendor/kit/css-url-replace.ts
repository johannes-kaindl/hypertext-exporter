// vendored from obsidian-kit@0.164.9, src/pure/css-url-replace.ts — do not hand-edit; re-vendor via tools/sync-kit.sh
/** Replaces the address inside `url(…)` calls of a stylesheet or a `style` value; everything else stays byte for byte.
 *  The finding of the calls is code-kit `css-rules` (`readCssUrls`). Pure. */
import { readCssUrls } from "./css-rules";

/** `next(value)`: the new address (a `data:` URL, so it holds no quote), or `null` to leave the call. Unclosed calls stay. */
export function replaceCssUrls(css: string, next: (value: string) => string | null): string {
  let out = "";
  let at = 0;
  for (const call of readCssUrls(css).calls) {
    if (!call.closed || call.start < at) continue;
    const url = next(call.value);
    if (url === null) continue;
    out += `${css.slice(at, call.start)}url("${url}")`;
    at = call.end;
  }
  return out + css.slice(at);
}
