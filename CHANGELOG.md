# Changelog

All notable changes to this project are documented here. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html) (without a `v` prefix).

## [Unreleased]

## [0.9.2] — 2026-12-31

### Security

- While Obsidian draws the note for an export, nothing is requested from the web: every web address in the text points to a host that cannot exist until the note is built, so an unusual way of writing a picture cannot get through either. The check on formulas stays in place for another 30 seconds, so a diagram or an embedded note that is drawn late is covered too.

### Changed

- The report says how many diagrams and search blocks are shown as source text and how many views of a Base go without cover pictures.

### Fixed

- Where a note mentions `<style>` in inline code, inline code and indented code below that paragraph come out as written.
- “Insert export recipe” and the command line action `insert-recipe` write into the open editor, so text that is not saved yet stays, and report success only when the note on disk holds the recipe. If saving fails, a message names the note. If the front matter cannot be extended safely, the command says so before asking.
- Rare losses of settings are closed: on a new device that receives a damaged `data.json`, a change you make no longer overwrites it.

## [0.9.1] — 2026-12-26

### Changed

- A Mermaid diagram that could load something from the web stays as code, in doubt as well.
- Pictures and media from the web are named “not in the page” in the findings and on the page.
- A theme file of yours that refers to something outside (`@import`, a `url()` to another place) or cannot be checked is named in the findings, with line and target. Until now it was missing from the page without a word.
- The “Export” panel names both output forms, the 20 MB limit and the recipe keys `output` and `output_limit_mb`.

### Fixed

- **Missing text:** if a note has three backticks inside a comment (`%%` or `<!-- -->`) or a formula, everything from there to the next code block was missing from the page. The report only said that a code block was lost. If you exported such notes with an earlier version, export them again.
- If `data.json` is there but cannot be read (damaged or half synced), the plugin does not start. Until now it started with default settings. The file stays as it is. A notice names it and offers “Start over with default settings”, which keeps the damaged file under another name. As soon as a readable version arrives, for example from Obsidian Sync, the plugin starts by itself.
- An embedded note lost its whole text on the page when it held a single picture, video or audio file that could not be embedded, for example a picture from the web. Only the medium is replaced now. If you exported such notes with an earlier version, export them again.
- An embedded PDF is in the package and its link opens it (`output: package`, and `auto` above the size limit). Since 0.8.3 the file was missing, although the entry for 0.8.3 said that it was included. If you passed on such a package, export it again.
- A video with an SVG as its preview image can be exported to a single file. Until now the final check stopped the export. A drawing that is rejected is named in the findings; the video stays.
- With the destination “Share / open in another app”, changing between page and package no longer asks whether to delete a file that was the plugin's own last export. The message of the check no longer claims that no file is left: the page is kept until the next export.
- The finding about a theme marked as internal no longer warns of embedded fonts, because the font files of a theme never get into the page.
- An embedded note with a `<picture>` from the web no longer holds up the export for 10 seconds.
- Command line: a control character in an answer (from a note title, for example) can no longer clear the terminal or cover earlier lines.
- README, SECURITY.md and the recipe reference say where web pictures are requested: on a computer the export does not request them, except for some content of embedded notes, which SECURITY.md lists. On an iPhone, Obsidian still requests a picture written as `![](https://…)` during the export, although it is not in the page. iPad is not measured.

### Known limits

- As in 0.9.0: where a note mentions `<style>`, `<script>`, `<pre>` or `<textarea>` in inline code without the matching closing tag later, inline code and indented code in the paragraphs below can look wrong on the page: `&lt;style>` instead of `<style>`, and a long string instead of the address in an example such as `<img src="https://…">`. Code blocks between backticks are not affected, unless the recipe sets `blocks: all`. The next version is planned to correct this.
- In a single file, an embedded PDF is not in the page; the page shows its name. Use `output: package`, or pass the PDF on separately.
- A Mermaid diagram with a backslash in it, for example a formula such as `$$\frac{a}{b}$$`, stays as code. Formulas without a command, such as `$$x^2$$`, and line breaks written as `\n` are fine.

## [0.9.0] — 2026-12-24

### Security

- SVGs with network access are rejected.

### Added

- A theme file marked with the comment `/* ht-sharing: internal */` is named in the findings and in the export stamp. Each `ht-` setting needs a comment of its own.

## [0.8.3] — 2026-12-24

### Fixed

- Export no longer loads images or media from web addresses while drawing the exported note. Embedded notes are an exception and can still load some web addresses, see SECURITY.md.
- PDF attachments are included in package output; the settings text names the iOS limits.

## [0.8.2] — 2026-12-23

### Fixed

- README: web images are not embedded in the export, but Obsidian may still load them while drawing the note. The earlier text said they are not loaded.

## [0.8.1] — 2026-12-22

### Changed

- README: install from Community plugins first; settings screenshot updated.

## [0.8.0] — 2026-12-22

### Added

- State grids (`grids`) and package output (`output: package`, and `auto` above `output_limit_mb`): index.html plus media files, shared as a ZIP; existing files that the plugin did not write are never overwritten; large media go into the package without being turned into data: URLs first.

### Changed

- The plugin is built with obsidian-kit 0.161.1 and code-kit 0.131.1.

## [0.7.1] — 2026-12-17

### Security

- The final check also reads URL attributes of the parsed page and rejects file:, app: and capacitor: targets written without slashes (e.g. file:etc/passwd, in srcset, cite, background, ping).

### Fixed

- Mermaid edges and arrowheads are visible on the exported page in the dark scheme.

## [0.7.0] — 2026-12-13

### Changed

- MathJax fonts are embedded in the exported page.

### Fixed

- The plugin API's export respects a running export (`export.busy`), the findings summary uses the singular, and links to notes with decomposed (NFD) names resolve.

## [0.6.1] — 2026-12-11

### Added

- The help row in the settings has a button to request a feature.

### Fixed

- A second export is refused while one is running, whether it was started from the view, a command or the command line.

### Security

- A note with a `<form>` whose fields carry certain names no longer trips up the safety pass that removes active content from the export.
- A crafted SVG image can no longer freeze Obsidian during an export, and SVG drawings that would take very long to display are caught more reliably.

## [0.6.0] — 2026-12-10

### Added

- An open export view shows the findings of a run started from the command line.

### Changed

- The entry note field of the export view reads *Automatic*; the text below it says which note that is.
- Command line: a second export started while one is still running is refused.

### Fixed

- *Check HTML export* no longer reports a difference after a folder export without a recipe.

## [0.5.0] — 2026-12-09

### Added

- **Themes for the page.** A new setting *Theme* picks the look of the exported page: the default, the active Obsidian theme, any installed theme, or a `.css` file from the themes folder, plus *Custom CSS* appended after it. A note picks its own with `theme` in the `hypertext:` block, else with the property `webpage-theme` or `theme`. A theme gives colors, fonts and sizes as checked values; its style sheet never goes into the page. What a theme cannot give shows up in the findings (`theme.problem`). Without a theme and without custom CSS the page looks as before.

### Changed

- **Themes folder** now has an effect; its value is kept. The disabled *Theme* field of the export view is gone.
- Command line: `hypertext-exporter:status` also names `theme` and `themes_folder`.

## [0.4.0] — 2026-12-08

### Added

- **Output destination "Attachment folder":** the page is written to the folder Obsidian uses for attachments of the note (set in Files and links), next to the folder choices that were there before. Measured in Obsidian 1.15.1 with the attachment setting at the vault root, the note's folder, a subfolder of it and a fixed folder that did not exist yet: the export landed in the folder the setting names and the check found it there.

### Changed

- **Settings page:** the settings open as one overview with the sections Storage and Appearance. The output destination is the row shared with the other exporters; the stored value is kept as it was.
- **Command line:** `hypertext-exporter:status` now names the output destination `besideNote`, `attachmentFolder`, `customFolder` or `share` instead of `beside-entry` and `folder`.
- The code of the plugin moved into obsidian-kit (`src/apps/hypertext-exporter`) and is vendored from there; commands, settings, the command line actions and their parameters are unchanged.

## [0.3.0] — 2026-12-05

### Added

- Commands for Obsidian's command line interface (Obsidian 1.12.2 or newer): `hypertext-exporter:status`, `hypertext-exporter:export` (a note or a folder, with `dry-run`), `hypertext-exporter:check-export` (compares with the page at the destination, writes nothing) and `hypertext-exporter:insert-recipe` (with `dry-run`; a real run needs `overwrite`). `export` and `check-export` end with an error after 240 s; an export that reaches this limit writes nothing.

### Changed

- obsidian-kit 0.131.0 and code-kit 0.109.0. A note embedded inside a heading splits the heading like a paragraph; with text on both sides of the embed the page then has two headings of that level.

### Security

- The guards of the exported page read CSS the way the browser does (an escaped `@\69mport` is an import, a quoted `url("…")` ends at a line break), so such spellings no longer get past them. An element with more than 1,000 attributes is removed with its content, and a very long list of dropped styles no longer slows the export.

## [0.2.0] — 2026-12-02

### Changed

- The description of the “Themes folder” setting now says that themes are not built yet and the setting has no effect.
- Obsidian 1.15.1 or newer is required. The settings page uses Obsidian's own settings list; the export folder now shows up only while the page is saved to a folder in the vault.
- obsidian-kit 0.116.0 and code-kit 0.97.0.

### Added

- Audio and video are embedded in the page, with controls, loading only their header until played and never starting by themselves. A single medium above `output_limit_mb` (20 MB) is left out with its name and size; with `remote_images: skip` media with a web address stay a link.

## [0.1.1] — 2026-12-01

### Fixed

- The size limit `output_limit_mb` counts a megabyte as 1,000,000 bytes, like the size shown in the findings; before, a page shown as 20.5 MB stayed below a limit of 20 MB without a warning.
- The page is built without `document.createElement` in the plugin's own code (store review `prefer-create-el`, 25 warnings for 0.1.0); the exported page is byte for byte the same.

### Changed

- obsidian-kit 0.115.0 and code-kit 0.96.0: a note embedded as a block (`![[note]]`) no longer adds the warning `guard.reparse`.
- The note link in the findings list opens a new tab with Ctrl or Cmd, like other links in Obsidian; a note that no longer exists is not created by the click.

## [0.1.0] — 2026-11-25

### Added

- Export of a folder of notes, or of a single note, as one self-contained HTML page: commands **Export folder as HTML page…** and **Export current note as HTML page**, entries in the file menu of folders and notes, and the Hypertext Exporter panel with the tabs **Export** and **Findings**.
- Export recipe: the `hypertext:` block in the front matter of the entry note names the sections, their order, groups, overview tables, summary lines, sources outside the folder and the title; German aliases for every key; **Insert export recipe** writes a starting block. Unknown keys are warnings, wrong values stop the run, keys that are not built yet are answered with a warning.
- Notes become foldable blocks; callouts with `-` or `+` fold as written; sections of the entry note fold from a chosen heading level.
- Stable anchors and jumps between the notes of the set; links to notes outside the set, links without a target and other schemes stay as text and are listed.
- Overview tables and summary lines built from front matter fields; ordering by name, number prefix, first mention, or a field; grouping by one or two fields.
- Recipe: `sources` in a section makes one group over several sources (for example Interviews > run > persona > interview), listed with its sources in the navigation; `label` names a value in the summary line (`Status: planned`); `title_from` takes the title of a field group from another field than the grouping value, with a finding `set.group-title` when the notes of a group disagree. Recipes without these keys keep their groups, titles and anchors; two sections naming the same source now show it once, with a warning.
- Images, including SVG, are embedded in the page; images with a web address are not loaded. Audio, video and other attachments show their file name.
- Search and fold helpers in the page: blocks without the words are hidden, blocks with them open and the words are highlighted, **Expand all** and **Collapse all**, the print view opens everything.
- Findings list with fixed codes after every export, and a result file `<note name>.export.json` beside the page. The message of a finding follows the language of the Obsidian interface (English or German); the code is the contract.
- **Check HTML export** rebuilds the page and compares it byte for byte; **Open HTML export** opens it.
- Command line: `obsidian eval` with `app.plugins.plugins['hypertext-exporter'].api.exportAndWait('<path>')` runs an export and returns the result file.
- Settings: where to save the page (beside the entry note, a folder in the vault, or the share sheet) and the export folder.
- Light and dark colours that follow the reader's device; a layout that needs no sideways scrolling at 390 pixels.
- Documentation: README in English and German, getting started, recipe and findings reference, security and determinism, troubleshooting.

### Security

- Text from a note does not become a program in the page: Obsidian's renderer, then a protection pass of the plugin (scripts, event attributes, `javascript:` targets, frames, forms, `<base>`), then a content security policy with checksums, `default-src 'none'`.
- The protection pass reads the tree of each note again until it is stable (code-kit 0.89.0): a note whose content does not settle after three rounds is not taken over and stops the run with `guard.reparse` and the path of the note; links in the body, `<meta http-equiv>`, `name` on images, fixed or sticky positions and popover attributes are removed.
- A second protection pass runs on the finished page read back from its text; if it still finds active content, nothing is written.
- The finished page is checked for `app://`, `capacitor://`, `file://` and the path of the vault; a hit stops the run.
- Raw frames in note text are replaced before drawing; the recipe switch `blocks` decides which code blocks other plugins may draw.

### Known limits

- On iPhone and iPad the Files app shows the page in a preview without its script: folded sections open and close, search and *Expand all* are missing, and its share sheet offers no browser. Served from a web address, Safari on an iPhone runs the page with search; a large page (10 MB measured) does not load completely there.
- Mermaid diagrams need a recent Obsidian: under Obsidian 1.12.4 they are left out of the page with a finding (see the README).
