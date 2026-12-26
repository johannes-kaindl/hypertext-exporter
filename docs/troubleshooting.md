---
plugin: hypertext-exporter
bereich: how-to
summary: "Each entry starts with what you see, then the cause and what to do."
---

# Troubleshooting

Each entry starts with what you see, then the cause and what to do. The notices and the text of every finding are in the language of the Obsidian interface, English or German. The code in the Findings tab is what to look up in the [findings reference](reference/findings.md).

## The export is not available yet.

**Cause:** the command ran before the plugin had finished loading, or the plugin failed to load.

**Fix:** wait a moment and run the command again. If it stays, switch the plugin off and on under *Settings* → *Community plugins*.

## Hypertext Exporter has not started, because its settings file cannot be read

> Hypertext Exporter has not started, because its settings file cannot be read (…). This way the file stays as it is. Restore it from a backup or from the version history of Obsidian Sync, and Hypertext Exporter starts by itself. Or start over: the damaged file is kept under another name, and your synced devices get the new settings too. The command “Hypertext Exporter: Check settings file” shows this notice again.

**Cause:** the file `data.json` in the plugin folder is there but damaged, empty or only half synced. The plugin does not start with default settings in its place. Until the file is readable, its commands, the sidebar and the settings are missing; only the command **Check settings file** is there.

**Fix:** if Obsidian Sync is still running, wait: the plugin starts by itself as soon as a readable file arrives. Otherwise restore `data.json` from a backup or from the version history of Obsidian Sync. If you have neither, press **Start over with default settings** in the notice. The damaged file is then kept in the same folder as `data-unreadable-<checksum>.json`, and a second notice names the place. If the notice says that the file could not be renamed, nothing was changed; the text in brackets gives the reason.

## The settings could not be saved

> Hypertext Exporter: The settings could not be saved (…). Your latest change is lost when Obsidian closes. Check the free disk space and whether the file is write-protected.

> Hypertext Exporter: The settings file has been locked for a minute (…), so it is unclear whether your latest change was saved. Another program may be using the file.

**Cause:** the plugin reads the settings file again after saving and did not find your change there, or could not read the file. The disk may be full, the file may be write-protected, or another program may be using it.

**Fix:** check the free disk space and the write protection of the file named in the notice, close the other program, and make the change again.

## Settings have arrived from another device and replaced your latest change on this device.

**Cause:** a newer settings file arrived, for example from Obsidian Sync, before your change was safely in the file here.

**Fix:** make the change again.

## Hypertext Exporter did not start completely.

**Cause:** the settings file became readable again, or you started over with default settings, but the start of the plugin failed after that.

**Fix:** turn the plugin off and on again under *Settings* → *Community plugins*.

## An export is already running. Wait for it to finish.

**Cause:** you started a second export while one was still running. It can come from the sidebar, a command, the file menu, the command line or a script. Only one export runs at a time, and the second one is not started.

**Fix:** wait until the first export has finished, then start yours again.

## The export stopped with N error(s). No page was written. See the findings.

**Cause:** at least one finding is an error. The page is only written when there is none.

**Fix:** open the **Findings** tab and read the entries marked **Error**. The most common are a wrong value in the recipe (`recipe.invalid`, the entry names the key), a version the plugin does not read (`recipe.version`) and an empty folder (`set.empty`). The [findings reference](reference/findings.md) lists every code.

## The Obsidian window is hidden

The Findings tab shows the error `render.hidden-window`, and no page is written.

**Cause:** the Obsidian window was minimised or covered completely. Obsidian then slows its renderer down so far that the export would never finish, so the plugin stops before it starts.

**Fix:** bring the window forward and keep it visible until the notice **Page saved** appears. Do not minimise it during an export that runs from a script either.

## Export cancelled. No page was written.

**Cause:** you pressed **Cancel** in the progress notice.

**Fix:** nothing is wrong; an earlier page at the same place is left untouched. Run the export again.

## The export failed: …

**Cause:** an unexpected error. The text after the colon names it, and the Findings tab shows it as `export.failed`.

**Fix:** run the export once more. If it repeats, report it with the text, your Obsidian version and the plugin version.

## This note already has a hypertext block. Nothing was changed.

**Cause:** you ran **Insert export recipe** on a note that already carries a `hypertext:` block.

**Fix:** edit the block by hand. See the [recipe reference](reference/recipe.md).

## The export recipe could not be inserted.

> The export recipe could not be inserted. The front matter of this note is not in a form the plugin can extend safely.

**Cause:** the front matter of the note is not valid YAML, or has a shape the plugin does not dare to extend.

**Fix:** correct the front matter (or add the `hypertext:` block by hand), then run the command again. The plugin never rewrites a note it cannot read safely.

## No export yet. Export the note or its folder first.

**Cause:** **Check HTML export** or **Open HTML export** found no page at the destination of the settings. The page may have been moved, or the destination setting changed since the export.

**Fix:** export again, or set the destination back to where the page lies.

## The export differs from a fresh run, starting at byte N.

**Cause:** the page on disk is not what the plugin builds today. Either a note changed, or the environment did: the Obsidian version, the plugin version, or a plugin that draws blocks. The stamp in the `<head>` of both pages shows the versions.

**Fix:** if you want the page to match today's notes, export again. Why bytes can move: [Security and determinism](explanation/security-and-determinism.md#determinism).

## The check could not rebuild the page. See the findings.

**Cause:** **Check HTML export** draws the page again before it compares. That new run stopped with an error, for example a wrong value in the recipe or a hidden window, so nothing was compared. The page on disk is unchanged.

**Fix:** open the **Findings** tab, correct what is marked **Error**, and run the check again.

## Nothing to compare: with the target Share the page is kept only until the next export.

**Cause:** with the destination **Share / open in another app**, the page lies only in a hidden folder of the vault until the next export to this destination, and the check does not compare it.

**Fix:** set **Output destination** to **Beside the note**, **Attachment folder** or **Custom folder** if you want to check a page.

## Files in the share folder disappeared

**Cause:** the destination "Share / open in another app" writes to a hidden folder in the vault and deletes older files of the same kind there at the next export, without asking.

**Fix:** never keep a page there. Set **Output destination** to **Beside the note**, **Attachment folder** or **Custom folder** for pages you keep.

## A video, audio file or PDF is not in the page

The Findings tab shows `media.later` or `media.not-embedded`, and the page shows the file name.

**Cause:** this version embeds images (PNG, JPEG, GIF, WebP, AVIF and SVG), audio and video. With the package form a PDF becomes a file in `media/` with a link; in a single file, and for other attachments, the page shows the file name (`media.later`). With `output: file`, a single medium larger than `output_limit_mb` (20 MB unless the recipe says otherwise) is left out (`media.not-embedded`, with its size).

**Fix:** for a medium that is too large, use `output: package` (it becomes a file beside the page), raise `output_limit_mb`, or use a smaller file. With `output: auto` the page becomes a package above 256 MB, even with a higher `output_limit_mb`. For a PDF use `output: package`; otherwise the file name stays on the page so the reader knows what was there.

## An image with a web address is missing

The Findings tab shows “From the web, so not in the page: …” (`media.remote-skipped`).

**Cause:** the page loads nothing from the web, so a remote image is not embedded and stays a link with a note. On a computer the export does not load it either (exception below). On an iPhone, Obsidian still requests a picture written as `![](https://…)` while it draws the note, so its server learns of the export; the picture is not in the page. iPad is not measured. Exception everywhere: content of an embedded note that loads as soon as it exists (raw HTML such as a `poster` or a `url(...)` in a `style`, a YouTube or tweet embed, a formula that loads) is still requested.

**Fix:** save the image into the vault and embed it from there.

## A diagram is code on the page

**Cause:** a Mermaid diagram that could load something from the web stays as code, in doubt as well. That includes a diagram with a backslash in it, for example a formula such as `$$\frac{a}{b}$$`.

**Fix:** leave out the web address or the formula command. Formulas without a command, such as `$$x^2$$`, and line breaks written as `\n` are drawn.

## A link became plain text

The Findings tab shows `link.outside` or `link.unresolved`.

**Cause:** the link points to a note outside the exported set, or to a note that does not exist. The page keeps the text with the target in brackets.

**Fix:** move the note into the folder (or add its folder as a `source` in the recipe), or correct the link.

## Formulas look slightly different

The Findings tab shows `math.font-url`.

**Cause:** a maths font could not be loaded from the app, so formulas use a fallback font.

**Fix:** restart Obsidian and export again; the formulas are correct, only their letter shapes differ.

## Formulas are shown as written

The Findings tab shows `math.shown-as-source`.

**Cause:** the note has a MathJax command that can load something (such as `\style` or `\mmlToken`) together with `url(...)` or `mmlToken`. To keep the export from loading it, all formulas of this note stay as text.

**Fix:** take that command out of the note, or move the formula to a note of its own.

## A theme or custom CSS is missing something

The Findings tab shows `theme.problem`.

> Theme “…” refers to something outside its own file, which is missing from this export. Line 3: @import loads another file (…)

> Your custom CSS was left out of this export. Line 3: this loads a file from outside (…)

**Cause:** the message names it. A theme file of yours or the **Custom CSS** refers to something outside (`@import`, a `url()` to another place), or a line cannot be checked. Custom CSS is then left out as a whole; of a theme file only the part outside is missing. It is the same code when a theme is not available, cannot be read or gives no usable colors for one side.

**Fix:** remove the line that the message names, or put the content of the other file into your own. For missing colors, write the background and the text color directly into the theme file.

## The search field is missing

**Cause:** the field is shown by the page's script. In a viewer that does not run scripts (some mail previews and file previews), the page is still readable, but without search.

**Fix:** open the file in a browser.

## Nothing was written: the package folder holds other files

The Findings tab shows `output.package-foreign`: “Nothing was written: … already exists and was not written by this plugin. Move or rename it, or rename the entry note.”

**Cause:** the folder `<name>-package/` (or a file in it) exists and this plugin did not write it, you edited the exported page, or the list `hypertext-package.json` is missing from the folder. The plugin recognises its own files by that list.

**Fix:** move or rename the folder, or rename the entry note, and export again.

## The export stops with `final.forbidden` although the note has no such link

**Cause:** the finished page is checked as text. A note that only mentions an address such as `file:///x` (also written as an entity or percent encoded, and also inside a code block) counts, so that no local address can reach the page.

**Fix:** write the address differently, for example with a space after the colon.

## Getting help

Still stuck? [Open an issue](https://github.com/johannes-kaindl/hypertext-exporter/issues) with your Obsidian version, the plugin version (*Settings* → *Community plugins*) and what you expected to happen.
