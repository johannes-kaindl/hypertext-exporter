---
plugin: hypertext-exporter
bereich: reference
summary: "Every export ends with a list of findings, in the Findings tab of the panel and in the result file next to the page."
---

# Findings reference

Every export ends with a list of findings, in the **Findings** tab of the panel and in the result file next to the page. As a rule the list names what the page lacks. It does not name what you leave out by rule: notes and folders with the number prefix `0`, notes and folders that `sections` does not list, and front matter the recipe does not use.

There are three severities. An **error** stops the run before the file is written. A **warning** means the page is written but something in it is not as the note says. A **notice** reports a decision or a size and needs no action. The codes are fixed; the message text of a finding follows the language of the Obsidian interface (English or German), in the panel and in the result file. Match on the code, not on the text.

The result file is `<note name>.export.json`. It holds `ok`, `path` (the page, or `null`), the counts `errors`, `warnings` and `infos`, and the list of findings with `severity`, `code`, `message` (in the language of the interface at the time of the run) and where known `notePath` and `recipePath`. After the export of a folder it also holds `folder`; the check reads it to build the same set again. It is written for every run except the target "Share". See [Export from the command line](../how-to/export-from-the-command-line.md).

## Recipe

| Code | Severity | Meaning |
|---|---|---|
| `recipe.unknown-key` | warning | A key the recipe does not know. It is ignored. The finding names the key. |
| `recipe.invalid` | error; warning for an empty source, a source shown by an earlier section, or more `title_from` fields than `group_by` levels | A value of the wrong type or outside the allowed values, a section without a target, two sources with one key, a path outside the vault, a group over several sources without `title` or with an empty list. |
| `recipe.value-later` | error | A value that applies from a later version, for example `embeds: live`. |
| `recipe.version` | error | A `version` this plugin does not read. |
| `recipe.not-yet` | warning | A key that is read but not built yet: `remote_images: embed`. |
| `theme.problem` | warning | The theme could not give something: unknown name, no usable colors for a side, not readable, custom CSS that would load something and was left out, or a theme file of yours that refers to something outside its own file or cannot be checked (that part is missing from the page). The export goes on with the default look there. |
| `theme.internal` | notice | The theme file you chose is marked `/* ht-sharing: internal */`, so it is not meant for others. The stamp of the page says so too. |

## Set of notes

| Code | Severity | Meaning |
|---|---|---|
| `set.empty` | error | There is nothing to export. |
| `set.empty-file` | notice | A note without a body was skipped. |
| `set.excluded` | notice | A note with `exclude` was skipped. |
| `set.no-group-value` | notice | A note has no value in a `group_by` field and sits in the group "—". |
| `set.group-title` | warning; notice if no note has a value | The notes of a group carry different values in the `title_from` field (the first one is the title), or none carries one (the grouping value stays the title). |

## Drawing

| Code | Severity | Meaning |
|---|---|---|
| `render.hidden-window` | error | The Obsidian window is hidden or minimised. Obsidian slows its renderer down so much that the export cannot finish, so the run stops before drawing. Keep the window visible while an export runs. |
| `render.timeout` | warning | Drawing a note was not finished in time; the note may be incomplete. |
| `render.placeholder` | warning | A block still showed a placeholder (for example "Loading") when the time was up. |
| `render.placeholder-lost` | warning | A code block was lost while drawing and is missing from the page. |
| `render.failed` | warning | A renderer reported an error. |
| `render.mermaid-missing` | warning | Some Mermaid diagrams were not drawn. |
| `render.metadata-not-ready` | warning | Obsidian had not indexed an embedded note after five seconds, so an embedded section of it may show the whole note. The note was drawn anyway; export again once Obsidian has finished indexing. |
| `prepare.frame-replaced` | notice | A raw frame (`<iframe>`, `<object>`, `<embed>`, `<webview>`) in the note text was replaced by a text such as `[iframe]` before drawing. It is not on the page. |
| `freeze.empty-block` | warning | A block stayed empty. |
| `freeze.canvas-failed`, `freeze.canvas-blank` | warning | A canvas could not be turned into an image, or was drawn empty. |
| `guard.removed` | notice, warning for SVG | The protection pass removed active content: a script, an event attribute, a `javascript:` target, a form, a frame. A rejected drawing is a warning because it is missing from the page. |
| `guard.reparse` | error, warning | The protection pass read the text of a note a second time and the content came out differently, the sign of a crafted note. It is a warning when the note stays on the page in the form a browser reads from it. It is an error, with the path of the note, when the content did not settle after three rounds: the note was not taken over, all of its content was removed, and no page is written. |
| `math.font-url` | notice | A maths font was not embedded; formulas use a fallback font. |
| `math.shown-as-source` | notice | A formula in the note could load something from the network, so all formulas of this note are shown as written. |

## Media and links

| Code | Severity | Meaning |
|---|---|---|
| `media.not-embedded` | warning | An image, audio or video file could not be embedded, or is larger than `output_limit_mb` (only with `output: file`). The page shows the file name (and the size) instead, never the old address. |
| `media.remote-skipped` | notice | An image, audio or video file with an address on the web was not embedded; the page has a link instead (a `poster` is left out without one). On a computer the export did not load it either, except for some content of embedded notes. On an iPhone, Obsidian still requests a picture written as `![](https://…)` while it draws the note, also where the message says “not loaded”. More under `remote_images` in the [recipe reference](recipe.md#top-level). |
| `media.later` | notice | A PDF (with `output: file`), another attachment or a subtitle track is not embedded in this version. The page shows the file name. |
| `media.svg-rejected` | warning | A vector image was rejected by the check and is missing. |
| `link.outside` | warning | A link points to a note outside the set. It stays as text with the path. |
| `link.unresolved` | warning | A link target does not exist. It stays as text. Also shown for an embedded PDF with `output: auto` or `package`: the PDF is not in the export, and there is no file at the path under `media/`. |
| `link.scheme` | notice | A link with a scheme other than `http`, `https` or `mailto` stays as text. |
| `link.heading-missing`, `link.block` | notice | The heading or block of a link is not on the page; the link jumps to the note. |
| `embed.outside` | warning | An embedded note lies outside the set. It is included anyway. |
| `embed.missing` | warning, notice | An embed has no target, or was not loaded when drawing stopped. |
| `embed.missing-section` | warning | A section or block named in an embed does not exist; Obsidian embeds the whole note. |

## Anchors, fields, output

| Code | Severity | Meaning |
|---|---|---|
| `mark.duplicate` | error, warning, notice | An anchor appears twice on the page (an error), or a footnote or heading id was kept or replaced. |
| `mark.missing-target` | error, warning | A jump has no target on the page. |
| `field.missing` | warning | A field of an overview or summary line is missing or empty in some notes. |
| `field.attr-collision` | warning | Two fields give the same data attribute; only the first is set. |
| `heading.capped` | notice | A heading deeper than level 6 stays at level 6. |
| `final.forbidden` | error | The finished page contains an address that must never be in it (`app://`, `capacitor://`, `file://`) or the path of the vault. |
| `final.user-path` | warning | The page contains text that looks like a user folder (`/Users/`, `/home/`, `C:\Users`). It may be part of a note. |
| `final.guard` | error | The second protection pass still found active content in the finished page. Nothing is written. |
| `output.size` | notice | The size of the page. |
| `output.over-limit` | warning | The page is larger than `output_limit_mb` and the recipe says `output: file`. |
| `output.package` | notice | The page was written as a package: number of media files and total size. |
| `output.package-foreign` | error | The package folder or a file in it exists and was not written by this plugin. Nothing was written. |
| `output.write-failed` | error, warning | The page or the result file could not be written. |
| `export.failed` | error | The run failed with an unexpected error; the message names it. |
| `export.busy` | error | `exportAndWait` was called while another export was running. Nothing was written, not even a result file. |
