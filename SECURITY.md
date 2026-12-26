# Security Policy

## Supported Versions

Security updates are provided for the most recently released version of Hypertext Exporter. Older versions do not receive backported fixes; please update to the latest release.

| Version | Supported |
| ------- | --------- |
| Latest release | :white_check_mark: |

## Reporting a Vulnerability

Please do **not** report security vulnerabilities through public issues. Report them privately by email to **code@jkaindl.de** (PGP-encrypted mail is welcome). You will receive a prompt acknowledgement and updates as the fix progresses.

## Data Handling / Scope

Hypertext Exporter turns a folder of notes into an HTML page on your device:

- **Reads** the notes of the export set, what they embed (images, audio, video; a PDF goes only into a package), their front matter, and theme files you chose.
- **No network access of its own.** Images, audio and video with a web address are not embedded; the page shows a link. On a computer the plugin also keeps Obsidian from loading them while it draws the notes for the export. **On an iPhone this does not work for ordinary web pictures:** one written as `![](https://…)`, in the note itself or in an embedded note, was still requested while the note was drawn (5 of 5 runs each on an iPhone, 2026-12-25), so its server learns of the export. The picture is not in the page. One written as an `<img>` tag in the note itself was not requested (0 of 5). iPad is not measured. On a computer, a Mermaid diagram that could load something from the web stays as code on the page, also in an embedded note (measured with 28 diagrams, no request); diagrams are not measured on iPhone and iPad. Further limits: content of an *embedded* note that loads as soon as it exists (raw HTML such as a `poster` or a `url(...)` in a `style`, a YouTube or tweet embed, a formula that loads) is still requested, and so is anything another plugin loads from its own code blocks or post-processors. Formulas: if a note has a MathJax command that can load (such as `\style` or `\mmlToken`) together with `url(...)` or `mmlToken`, all its formulas are shown as written. A `url(...)` that macros only put together is not seen in the text; then only the second guard applies, and it was measured to miss a `cursor` image in a callout.
- **Writes the page** and a result file (`<name>.export.json`) to the output destination you set, replacing earlier files of the same name. A package (`<name>-package/`) is only written into an empty folder or one the plugin made itself, and nothing in it is deleted. The file `hypertext-package.json` in it lists the files the plugin wrote, with their checksums.
- **The share destination** uses a hidden folder in the vault. Earlier exports of the same file type there are deleted at the next export without asking; anything else is deleted only after you confirm.
- **Changes a note only** to add the export recipe: with the command *Insert export recipe* after you confirm, or with the command line action `hypertext-exporter:insert-recipe` when the call carries `overwrite`. That call does not ask in the app. A recipe that is already there stays as it is.
- **Settings file.** If `data.json` in the plugin folder cannot be read when the plugin loads, the plugin does not start and leaves the file as it is. Only when you choose *Start over with default settings* does it rename the file to `data-unreadable-<checksum>.json` in the same folder and begin with default settings; synced devices get these settings too. If the file is damaged while the plugin runs, the plugin keeps the settings it has, and the next save replaces the damaged file.
- **The exported page** contains every note of the set in full, folded ones included. It loads nothing when opened; details in [Security and determinism](docs/explanation/security-and-determinism.md).
- **No telemetry, no analytics, no remote logging.**

If you have questions about the plugin's data handling beyond what is described here, the same private contact applies.
