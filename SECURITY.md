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

- **Reads** the notes of the export set, what they embed (images, audio, video, PDF files for a package), their front matter, and theme files you chose.
- **No network access of its own.** Images, audio and video with a web address are not embedded; the page shows a link. The plugin also keeps Obsidian from loading them while it draws the notes for the export. Limits: raw HTML inside an *embedded* note that loads as soon as it exists (a `poster`, or a `url(...)` in a `style`) is still requested, and so is anything another plugin loads from its own code blocks or post-processors.
- **Writes the page** and a result file (`<name>.export.json`) to the output destination you set, replacing earlier files of the same name. A package (`<name>-package/`) is only written into an empty folder or one the plugin made itself, and nothing in it is deleted.
- **The share destination** uses a hidden folder in the vault. Earlier exports of the same file type there are deleted at the next export without asking; anything else is deleted only after you confirm.
- **Changes a note only** with the command *Insert export recipe*, and only after you confirm.
- **The exported page** contains every note of the set in full, folded ones included. It loads nothing when opened; details in [Security and determinism](docs/explanation/security-and-determinism.md).
- **No telemetry, no analytics, no remote logging.**

If you have questions about the plugin's data handling beyond what is described here, the same private contact applies.
