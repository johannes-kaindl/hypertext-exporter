---
plugin: hypertext-exporter
bereich: how-to
summary: "A script can start an export through the Obsidian command line and read the result."
---

# Export from the command line

A script can start an export through the Obsidian command line and read the result. This is for builds that run without you: the page is made by the plugin, in your running Obsidian.

## Requirements

- Obsidian with the command line enabled, and the vault open.
- The Obsidian window must not be minimised or hidden while the export runs. A hidden window stops the run with the error `render.hidden-window`.

## The plugin's own commands

Since the plugin registers commands at the command line (`hypertext-exporter:status`, `:export`, `:check-export`, `:insert-recipe`), a script does not need `eval` for these steps: they answer with a readable text or, with `format=json`, with one JSON object, and `export` has a `dry-run`. They are listed with their parameters in the [README, section Command line](https://github.com/johannes-kaindl/hypertext-exporter/blob/main/README.md#command-line). The plugin API below stays as it is.

## The call

```bash
obsidian eval code="await app.plugins.plugins['hypertext-exporter'].api.exportAndWait('Trail Notes/Trail Notes.md')"
```

The argument is the vault path of the entry note. The call waits until the export has finished and writes the page and the result file exactly as the command **Export current note as HTML page** does, to the destination set in the settings. If the note has a `hypertext:` block, the set is its folder; otherwise it is the note alone.

Only one export runs at a time. While another one is running, from the view, a command or the command line, the call answers at once with `"ok":false` and the finding `export.busy`, and writes nothing.

Use `eval`, not `obsidian command id=…`: a command returns before it has finished, `eval` waits for the result.

## The answer

The call returns the text of the result file, one JSON object:

```json
{"ok":true,"path":"Trail Notes/Trail Notes.html","errors":0,"warnings":3,"infos":2,"findings":[{"severity":"warning","code":"link.outside","message":"…","notePath":"Trail Notes/Trail Notes.md"}],"folder":"Trail Notes"}
```

- `ok` is `true` only when the page was written and no finding is an error.
- `path` is the vault path of the page (of a package: its `index.html`), or `null`. With the destination **Share / open in another app** it is always `null`, also when `ok` is `true`.
- `folder` is there only when the set was a folder.
- The exit code of `obsidian eval` is always 0, also when the export failed. A script must read `ok` from the answer.

The same text is in the file `<note name>.export.json` beside the page. With the destination **Share / open in another app** there is no result file, and the page lies only in the hidden folder `.hypertext-export/` of the vault until the next export to this destination.

## Check a page against its notes

The command **Check HTML export** builds the set of the last export again (after the export of a folder without a recipe, the folder that the result file names) and compares it byte for byte with the file at the destination. It reports "the same" or the first byte where they differ. This is how you find out that the environment (Obsidian version, plugin version, a plugin that draws blocks) has changed since the last export.
