# Hypertext Exporter

Export a folder of Markdown notes as one self-contained HTML page: foldable, searchable, and made from your notes, never written by a model.

[![License: AGPL-3.0](https://img.shields.io/badge/License-AGPL--3.0-blue.svg)](https://github.com/johannes-kaindl/hypertext-exporter/blob/main/LICENSE) [![Docs: CC BY-SA 4.0](https://img.shields.io/badge/docs-CC%20BY--SA%204.0-lightgrey.svg)](https://github.com/johannes-kaindl/hypertext-exporter/blob/main/LICENSE-DOCS) [![Release](https://img.shields.io/github/v/release/johannes-kaindl/hypertext-exporter?label=release)](https://github.com/johannes-kaindl/hypertext-exporter/releases) [![Platform: Desktop + Mobile](https://img.shields.io/badge/Platform-Desktop%20%2B%20Mobile-blue.svg)](https://github.com/johannes-kaindl/hypertext-exporter/blob/main/manifest.json)

> 🇬🇧 English · [🇩🇪 Deutsch](https://github.com/johannes-kaindl/hypertext-exporter/blob/main/README.de.md)

<p align="center"><img src="https://raw.githubusercontent.com/johannes-kaindl/hypertext-exporter/main/docs/images/hero-clip.webp" width="800" alt="A command in Obsidian exports the folder “Family Recipes” and reports the saved page. In the browser, a search for “lemon” leaves one match and opens the recipe “Lemon cake”."></p>

<p align="center">One command exports the recipe folder to an HTML page; in a browser, the search opens the matching recipe. The export took 1.4 s on this small example. The pauses are edited for reading, and opening the file is cut.</p>

## Features

- **The notes stay the source.** The page is a product: the same notes in the same environment give the same file, byte for byte. No time, no random value, no user path in it.
- **One file that stands alone.** Styles, images, audio, video and the one script are inside; opening it loads nothing from the web.
- **Folds like your notes.** Callouts with `-` or `+` fold as written; each note is a block that opens on click; a recipe can fold the sections of the entry note too.
- **Search that opens what it finds.** Type into the search field: blocks without the words disappear, blocks with them open and the words are highlighted. `Escape` puts everything back.
- **Overviews from front matter.** A table with one row per note, built from the fields you name; a summary line under each title.
- **Order and groups you decide.** By name, by number prefix, by first mention in the entry note, by a field, or grouped by one or two fields.
- **Findings, not silence.** Every link that could not be kept, every file that could not be embedded and every block that stayed empty is listed, with a code and a message in the language of the interface.
- **Check and command line.** *Check HTML export* rebuilds the page and compares it byte for byte; a script can start an export and read the answer.
- **Safe by construction.** Text from a note does not become a program in the page; three layers say why (see [How it works](#how-it-works)).

## Requirements

- **Obsidian 1.16.2** or newer.
- Desktop and phone. The plugin is not desktop-only and uses no Node module; the export was measured on an iPhone (see [Known limits](#known-limits) for what the page can do there). Android is not measured.
- A browser to open the result. The page reads without its script, but the search needs it.
- The Obsidian window must stay visible while an export runs (see [Known limits](#known-limits)).

## Install

**Community plugin list (recommended):** *Settings* → *Community plugins* → *Browse* → search for **"Hypertext Exporter"** → install and enable.

**Manual install:** copy `main.js`, `manifest.json` and `styles.css` from a [release](https://github.com/johannes-kaindl/hypertext-exporter/releases) into `<vault>/.obsidian/plugins/hypertext-exporter/`, then enable it under *Community plugins*.

**BRAT:** in the BRAT plugin choose *Add beta plugin* and enter `johannes-kaindl/hypertext-exporter`.

**From source:** clone the repository, run `npm install && npm run build`, then copy the same three files (`main.js`, `manifest.json`, `styles.css`) into the same folder.

## Usage

### Make a first page

1. Put the notes of a folder together; name the entry note like the folder (`Trail Notes/Trail Notes.md`) or let the plugin pick the first note.
2. Open the entry note and run **Insert export recipe**. It adds a `hypertext:` block to the front matter.
3. Run **Export current note as HTML page**. A notice says where the page was saved, and the **Findings** tab shows what happened.
4. Run **Open HTML export**.

The step-by-step version is [Getting started](https://github.com/johannes-kaindl/hypertext-exporter/blob/main/docs/getting-started.md).

### Ways into an export

| Where | What it does |
|---|---|
| Command **Export folder as HTML page…** | Opens the panel on the folder of the active note; press **Export folder**. |
| Command **Export current note as HTML page** | Exports without a dialog. A note with a `hypertext:` block stands for its folder; a note without one is exported alone. |
| File menu of a folder, **Export folder as HTML page…** | Opens the panel on that folder. |
| File menu of a note, **Export note as HTML page** | Same as the command. |
| Command **Check HTML export** | Rebuilds the page and compares it with the one at the destination. |
| Command **Open HTML export** | Opens the page in your default app (on a phone: the share sheet). |
| Command **Insert export recipe** | Writes a starting recipe into the front matter of the active note, after you confirm. The plugin writes into a note nowhere else, except with the command line action `insert-recipe` (see [Command line](#command-line)). |
| `obsidian eval code="await app.plugins.plugins['hypertext-exporter'].api.exportAndWait('<path>')"` | Starts an export from a script and returns the result file. See [Export from the command line](https://github.com/johannes-kaindl/hypertext-exporter/blob/main/docs/how-to/export-from-the-command-line.md). The exit code is always 0; read `ok` from the answer. |

<a href="https://raw.githubusercontent.com/johannes-kaindl/hypertext-exporter/main/docs/images/findings.png"><img src="https://raw.githubusercontent.com/johannes-kaindl/hypertext-exporter/main/docs/images/thumbs/findings.png" width="380" alt="The Findings tab after an export: “0 errors, 3 warnings, 2 notices” and five entries, each with its severity, a message, its code such as field.missing or link.outside, and a link to the note"></a><br><sub>The Findings tab after an export — click the preview for full size</sub>

### The recipe

The recipe is the `hypertext:` block in the front matter of the entry note. It names the groups, the order, the overview tables and what folds. Without it, a folder still gives a valid page: one group per subfolder, one block per loose note, everything closed.

```yaml
hypertext:
  version: 1
  title: Trail Notes
  sections:
    - folder: Routes
      overview:
        - status
        - distance_km
        - header: Plan
          template: "{status}, {distance_km} km"
      summary_line:
        - status
    - folder: Gear
  fold:
    headings_from: 2
```

<img src="https://raw.githubusercontent.com/johannes-kaindl/hypertext-exporter/main/docs/images/recipe-in-note.png" width="820" alt="The entry note in source mode with the hypertext block at the top of its front matter, and the Export panel beside it showing the folder Trail Notes, the entry note, the output form and the Export folder button">

Most keys have a German alias (`sections` is also `bereiche`); the [recipe reference](https://github.com/johannes-kaindl/hypertext-exporter/blob/main/docs/reference/recipe.md) names it. A misspelled key is a warning that names it; a wrong value stops the run before anything is written.

<a href="https://raw.githubusercontent.com/johannes-kaindl/hypertext-exporter/main/docs/images/page-mobile.png"><img src="https://raw.githubusercontent.com/johannes-kaindl/hypertext-exporter/main/docs/images/thumbs/page-mobile.png" width="380" alt="The same page on a phone-width screen of 390 pixels: the search row, the contents links and the opened entry section fit without scrolling sideways"></a><br><sub>The page at 390 pixels wide — click the preview for full size</sub>

### Known limits

- **The share folder is not a place to keep files.** With the destination "Share / open in another app", the page goes to a hidden folder in the vault, and the next export deletes older files of the same kind there without asking.
- **The exit code of the command line is always 0.** Read `ok` in the answer.
- **Do not minimise the Obsidian window during an export.** Obsidian slows a hidden window down so much that the export would not finish; the plugin stops with `render.hidden-window` instead.
- **Maths fonts make the page larger.** The MathJax fonts that the formulas need are put into the page (up to about 400 kB). A font that cannot be loaded from the app is left out and formulas use a fallback font (`math.font-url`).
- **A raw frame in a note is replaced by text.** An `<iframe>`, `<object>`, `<embed>` or `<webview>` in the note text becomes `[iframe]` and so on before drawing (`prepare.frame-replaced`).
- **PDF and other attachments are not embedded in the page.** With the package form (`output: package`, or `auto` above the limit) a PDF is written to `media/` and linked; otherwise the page shows the file name (`media.later`). Images (including SVG), audio and video are embedded. With `output: file` a single medium above `output_limit_mb` (20 MB) is left out with its name and size (`media.not-embedded`); the package form writes it as a file.
- **A Mermaid diagram with a backslash in it stays as code**, for example a formula such as `$$\frac{a}{b}$$`. Formulas without a command, such as `$$x^2$$`, and line breaks written as `\n` are fine.
- **Search highlights at most 5000 matches.** A word that straddles two text nodes is found but not highlighted.
- **A theme gives colors, fonts and sizes, not its style sheet.** The page keeps its own layout; rules, `@font-face` and images of a theme do not go into it, and fonts are not embedded. A reader without a theme's font sees a fallback.
- **An Obsidian theme that is not the active one only gives what it declares literally.** Many declare little that way: where the background or the text color of a side is missing, that side keeps the default colors, and the findings say so (`theme.problem`). The active theme is read as Obsidian shows it, but only in the mode (light or dark) Obsidian is in; the other side of the page, too, only gets what the theme declares literally. Many themes, the default one included, declare nothing usable there.
- **Not built yet, and not promised:** remote images. Their recipe key is read and answered with a warning (`recipe.not-yet`).
- **A package needs an empty place.** `output: package` (and `auto` above the limit) writes a folder `<name>-package/` with `index.html`, `media/` and `hypertext-package.json`, the list of files the plugin wrote there. The next export needs this list to recognise its own folder; readers of the page do not need it. The plugin writes into an empty folder or one it made itself, never over files it does not know, and it deletes nothing: media of an earlier export stay there. With the destination "Share / open in another app" the package is shared as a ZIP file without that list.
- **`<style>` in inline code can disturb the examples below it.** Where a note mentions `<style>` (or `<pre>`, `<script>`, `<textarea>`) in inline code without a later closing tag, inline code and indented code in the paragraphs below can look wrong on the page: `&lt;style>` instead of `<style>`, and a long string instead of the address in an example such as `<img src="https://…">`. Code blocks between backticks are affected only with `blocks: all`.
- **On iPhone and iPad the page opens as a preview without its script.** The export itself runs there (measured on an iPhone with iOS 26: under ten seconds, the same bytes twice, the same findings as on a Mac). The Files app shows the finished page in a preview that runs no script: the text is there and folded sections open and close, but the search row and the buttons *Expand all* and *Collapse all* are missing. Its share sheet offers no browser to open the file in. With search, the page only runs when it is served from a web address (your own website or a web server): measured on an iPhone, Safari searches a small page. A large page (10 MB measured) does not load completely in Safari on the iPhone, and its search field cannot be tapped. On a computer, every browser opens the file directly.
- **What the page does not protect against:** content that deceives, a plugin that acts while a note is drawn, and anyone who edits the finished file. See [Security and determinism](https://github.com/johannes-kaindl/hypertext-exporter/blob/main/docs/explanation/security-and-determinism.md).

## Command line

The plugin registers commands at Obsidian's command line interface. They need Obsidian 1.12.2 or newer (this plugin needs 1.16.2 anyway) and the interface switched on in Obsidian's general settings. They run as `obsidian <command>` against the running desktop app and answer in English. In a vault that is not the default vault they are only reached with `vault=<name>` **in front of** the command; without it the interface answers `Error: Command … not found`. The exit code of the interface is 0 also for an error and stderr stays empty; `obsidian-shell run` turns such an answer into exit 20. Add `format=json` for scripts and read `ok`.

| Command | Parameters | What it does |
|---|---|---|
| `hypertext-exporter:status` | | Lists the commands, the destination of the settings, and whether the window is visible |
| `hypertext-exporter:export` | exactly one of `path=`, `file=`, `folder=`; with `folder=` optionally `entry=`; `dry-run`, `limit=` (findings, default 20) | Writes `<name>.html` (as a package the folder `<name>-package/`) and the result file `<name>.export.json` to the destination of the settings; files of the same name are replaced without a question, as in the app |
| `hypertext-exporter:check-export` | `path=` or `file=` (the entry note); `limit=` | Draws the page again and compares it byte for byte with the one at the destination; writes nothing |
| `hypertext-exporter:insert-recipe` | `path=` or `file=`; `dry-run`, `overwrite`, `limit=` (lines of the block, default 40) | Adds the starting `hypertext:` block to one note; a real run needs `overwrite` because the app asks first |

`path=` and `file=` name a note: with a `hypertext:` block it stands for its folder, without one it is exported alone. `folder=` names a folder below the root, `entry=` the exact path of its entry note. `check-export` draws the set of the last export again: for a note with a `hypertext:` block its folder; for a note without one the folder that its result file names after a folder export (from the app or with `folder=`), otherwise the note alone. The command **Check HTML export** does the same.

```text
$ obsidian vault=<vault> hypertext-exporter:export folder=trail dry-run format=json
{"ok":true,"effect":"none","dry_run":true,"planned":{"effect":"created","paths":["trail/trail.html","trail/trail.export.json"]},"data":{"set":"folder","notes":2,"errors":0,"warnings":1, …}, …}

$ obsidian vault=<vault> hypertext-exporter:export folder=trail format=json
{"ok":true,"effect":"created","paths":["trail/trail.html","trail/trail.export.json"], …}

$ obsidian vault=<vault> hypertext-exporter:check-export path=Loose.md
Loose.html is the same as a fresh export of Loose.md.
info output.size: Size of the page: 23911 bytes (23.9 KB)

$ obsidian vault=<vault> hypertext-exporter:insert-recipe path=trail/trail.md format=json
{"ok":false,"error":{"code":"refused", …},"data":{"planned":{"effect":"changed","paths":["trail/trail.md"]}, …}, …}

$ obsidian vault=<vault> hypertext-exporter:insert-recipe path=trail/trail.md overwrite format=json
{"ok":true,"effect":"changed","paths":["trail/trail.md"], …}
```

- **Duration.** `export` and `check-export` answer when the notes are drawn. In a measured run with 60 invented notes (tables, callouts, images, maths, Mermaid) a call took about 18 seconds; 200 such notes took longer than 30 seconds. Both commands wait up to 240 seconds, then they end with an error, and an export that reaches this limit writes nothing.
- **A caller that gives up earlier does not stop the export.** `obsidian-shell run` ends a call after 30 seconds unless `--timeout` says otherwise; the export keeps running in Obsidian and writes its files. For larger sets use `obsidian-shell run --timeout 300 -- vault=<vault> hypertext-exporter:export …`.
- **Errors in a run.** A run that stops with errors answers `failed` and, like the command, writes only the result file with `ok:false`; the dry run writes nothing.
- **Refused, nothing written:** the destination **Share / open in another app** (it opens a dialog of the system) and a hidden or minimised Obsidian window.
- `paths` names the page and the result file. An export also creates a missing export folder and, as a package, the files in `media/` and `hypertext-package.json`.

## Configuration

*Settings* → *Community plugins* → **Hypertext Exporter**. The recipe in the entry note describes the content of the page. Theme and custom CSS can also be set here; the stamp of the page names the theme.

| Setting | Default | Meaning |
|---|---|---|
| Output destination | Beside the note | Or: **Attachment folder**, **Custom folder**, or **Share / open in another app** (a hidden folder, then the share sheet or the default app). The place does not change the page. |
| Custom folder | `exports` | Folder in the vault. Used only with the output destination **Custom folder**. |
| Theme | Default | Look of the page: the default, the active Obsidian theme, an installed one, or a `.css` file of the themes folder. A recipe or a note wins over this setting. |
| Themes folder | `hypertext-themes` | Folder in the vault with your own themes (`.css`). A value shared by the Settings Assistant goes first. If a theme is not meant for others, put the comment `/* ht-sharing: internal */` into its file: the findings and the stamp of the page then say so. Each `ht-` setting needs a comment of its own. If a theme file refers to something outside itself (`@import`, a `url()` to another place), that part is missing from the page and the findings name the line. |
| Custom CSS | empty | CSS appended after the theme. If it would load anything from outside, the export leaves it out and says so. |

The page is written as `<note name>.html`, a package as the folder `<note name>-package/`; next to it lies `<note name>.export.json`, the result file (not with the share sheet).

The recipe (`hypertext:` in the entry note). All keys, aliases and the rules of the values are in the [recipe reference](https://github.com/johannes-kaindl/hypertext-exporter/blob/main/docs/reference/recipe.md).

| Key | Values | Default | Meaning |
|---|---|---|---|
| `version` | `1` | `1` | Version of the recipe format. |
| `title` | text | title of the entry note | Title of the page. |
| `lang` | `en`, `de` | `en` | Language of the texts the page itself writes (search, skip link). |
| `sections` | list | one group per subfolder | Groups and loose notes: `folder`, `note`, `source`, or `sources` (one group over several sources), with `title`, `order`, `group_by`, `title_from`, `overview`, `summary_line` (columns may carry a `label`), `open`. |
| `sources` | list of folders | none | Folders outside the exported one that belong to it, with `key` and `title`. |
| `fields` | `title`, `order`, `exclude` | the fixed names | Which field of your notes holds the title, the order and the exclusion. |
| `fold` | `headings_from`, `linked_summary` | no folding | From which heading level on the entry note folds; whether a block shows the summary line of the note it links to. |
| `blocks` | `none`, `core`, `all` | `core` | Which code blocks may be drawn: none (Mermaid stays source), Mermaid and maths, or every plugin's. |
| `remote_images` | `skip` | `skip` | Images, audio and video with a web address are not embedded and become a note with the link; on a computer the export does not load them. A Mermaid diagram that could load something stays as code; an address that a diagram only shows or links does not matter. On an iPhone, Obsidian still requests a picture written as `![](https://…)` while it draws the note for the export; the page has only the note with the link. iPad is not measured. Exception everywhere: content of an embedded note that loads as soon as it exists (raw HTML such as a `poster` or a `url(...)` in a `style`, a YouTube or tweet embed, a formula that loads) is still requested. (`embed` is not built yet.) |
| `stamp` | `minimal`, `full` | `minimal` | `full` also lists the enabled community plugins in the head of the page. |
| `output` / `output_limit_mb` | `auto`, `file`, `package` / number | `auto` / `20` | `file` is one HTML file, `package` is a folder with `index.html`, `media/` and the list `hypertext-package.json`. `auto` takes the file up to the limit and the package above it; above 256 MB it always takes the package, even with a higher limit. |
| `grids` | `states`, `group_columns`, `row_note` | none | Tables whose cells are all state words are also drawn as a grid, see the [recipe reference](https://github.com/johannes-kaindl/hypertext-exporter/blob/main/docs/reference/recipe.md). |
| `embeds` | `static` | `static` | Nothing from the web is embedded. |
| `theme` | `default`, `obsidian`, `obsidian:<Name>`, name of a file in the themes folder | the setting | Look of the page. Without it the note's `webpage-theme` or `theme` property counts, then the setting. |

## How it works

The export is a fixed series of steps. The notes of the set are collected and put in order, the recipe is read and checked, and every note is drawn by Obsidian's own renderer in a hidden host in your window, so callouts, tables, footnotes, Mermaid and maths look as they do in Obsidian. A protection pass then removes active content, anchors and links are rewritten (a link to a note in the set becomes a jump, a link to the web or to a mail address stays a link, any other becomes text), blocks fold, overviews are built from the front matter, images are embedded as `data:` addresses (in the package form they become files in `media/`), and the page is assembled with one style block, one script and a content security policy that carries their checksums. Last, the finished text is read back and checked again.

The page is protected in three layers: Obsidian's renderer drops scripts, the plugin removes them again (and frames, forms and `<base>`) and then checks the finished page a second time, and the policy `default-src 'none'` stops anything that slipped through from loading or running. A stamp in the head of the page names the plugin version, the Obsidian version and language, the theme and the switches, without a date, so that a changed environment shows up as a changed file.

The pure parts (set, recipe, structure, page, checks) know nothing about Obsidian and are tested without it; only drawing and writing talk to Obsidian. The long version is [Security and determinism](https://github.com/johannes-kaindl/hypertext-exporter/blob/main/docs/explanation/security-and-determinism.md).

## Documentation

- [Documentation index](https://github.com/johannes-kaindl/hypertext-exporter/blob/main/docs/README.md)
- [Getting started](https://github.com/johannes-kaindl/hypertext-exporter/blob/main/docs/getting-started.md) — from the install to your first page
- [Troubleshooting](https://github.com/johannes-kaindl/hypertext-exporter/blob/main/docs/troubleshooting.md) — the messages you may see, what they mean and what to do

## License

AGPL-3.0-or-later — see [LICENSE](https://github.com/johannes-kaindl/hypertext-exporter/blob/main/LICENSE). The documentation is licensed CC BY-SA 4.0, see [LICENSE-DOCS](https://github.com/johannes-kaindl/hypertext-exporter/blob/main/LICENSE-DOCS).
