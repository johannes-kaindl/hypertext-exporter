import { describe, expect, it } from 'vitest';
import { stampMeta, type StampInput } from '../../src/core/stamp';
import { buildScreenDocument } from '../../src/vendor/kit/screen-document';

const BASE: StampInput = {
  pluginVersion: '0.1.0',
  obsidianVersion: '1.15.1',
  obsidianLang: 'en',
  themeKey: 'default',
  themeSha256: 'a'.repeat(64),
  blocks: 'core',
  embeds: 'static',
  remoteImages: 'skip',
};

/** Die Zeilen als `name=content`, wie sie in den Kopf gehen. */
const rows = (input: StampInput): string[] => stampMeta(input).map((r) => `${r.name}=${r.content}`);
const pluginRows = (plugins: StampInput['plugins']): string[] => rows({ ...BASE, plugins }).filter((l) => l.startsWith('ht-plugin='));

describe('stampMeta', () => {
  it('liefert bei zweimaligem Aufruf dieselben Zeilen in fester Reihenfolge', () => {
    expect(stampMeta({ ...BASE })).toEqual(stampMeta(BASE));
    expect(rows(BASE)).toEqual([
      'ht-plugin-version=0.1.0',
      'ht-obsidian-version=1.15.1',
      'ht-obsidian-lang=en',
      'ht-theme=default',
      `ht-theme-sha256=${'a'.repeat(64)}`,
      'ht-blocks=core',
      'ht-embeds=static',
      'ht-remote-images=skip',
    ]);
  });

  it('enthält keine Ziffernfolge, die einem Datum oder einer Uhrzeit gleicht', () => {
    const text = rows({ ...BASE, plugins: [{ id: 'dataview', version: '0.5.68' }] }).join('\n');
    expect(text).not.toMatch(/\d{4}-\d{2}-\d{2}/);
    expect(text).not.toMatch(/\d{1,2}:\d{2}/);
    expect(text).not.toMatch(/\d{4}\/\d{1,2}\/\d{1,2}/);
  });

  it('gibt Werte roh weiter und das Kit maskiert sie im Kopf (nichts bricht aus dem Attribut aus)', () => {
    const built = buildScreenDocument({ title: 't', lang: 'en', css: '', bodyHtml: '', headMeta: stampMeta({ ...BASE, themeKey: 'a"><script>x</script>', obsidianLang: "d'e<", plugins: [{ id: 'p<q', version: '1"0' }] }) });
    expect(built.ok).toBe(true);
    const html = built.ok ? built.html : '';
    expect(html).not.toContain('<script>');
    expect(html).toContain('content="a&quot;&gt;&lt;script&gt;x&lt;/script&gt;"');
    expect(html).toContain('content="d&#39;e&lt;"');
    expect(html).toContain('content="p&lt;q@1&quot;0"');
    for (const line of html.split('\n').filter((l) => l.startsWith('<meta name="ht-'))) expect(line).toMatch(/^<meta name="ht-[a-z0-9-]+" content="[^"<>]*">$/);
  });

  it('ohne plugins keine ht-plugin-Zeile, mit plugins eine je Eintrag nach id sortiert, unabhängig von der Eingabereihenfolge', () => {
    expect(pluginRows(undefined)).toEqual([]);
    const list = [
      { id: 'templater', version: '2.0.0' },
      { id: 'Dataview', version: '1.0.0' },
      { id: 'dataview', version: '0.5.68' },
      { id: 'banner', version: '3.1.0' },
    ];
    const expected = ['ht-plugin=Dataview@1.0.0', 'ht-plugin=banner@3.1.0', 'ht-plugin=dataview@0.5.68', 'ht-plugin=templater@2.0.0'];
    expect(pluginRows(list)).toEqual(expected);
    expect(pluginRows([...list].reverse())).toEqual(expected);
    expect(pluginRows([list[2] as { id: string; version: string }, list[0] as { id: string; version: string }, list[3] as { id: string; version: string }, list[1] as { id: string; version: string }])).toEqual(expected);
  });

  it('stamp: full schreibt den vollen Stempel: alle Felder von minimal in fester Reihenfolge, dann je ein ht-plugin-Eintrag je beteiligtem Plugin (Spec 10.8)', () => {
    const minimal = rows(BASE);
    const full = rows({ ...BASE, plugins: [{ id: 'templater', version: '2.0.0' }, { id: 'dataview', version: '0.5.68' }] });
    expect(full).toEqual([...minimal, 'ht-plugin=dataview@0.5.68', 'ht-plugin=templater@2.0.0']);
    expect(full).toHaveLength(minimal.length + 2);
  });

  it('ordnet die Plugins nach Codepunkt und nicht nach UTF-16-Einheit: U+FF5E vor U+1F600', () => {
    const list = [{ id: '\u{1F600}', version: '1' }, { id: '～', version: '1' }];
    const expected = ['ht-plugin=～@1', 'ht-plugin=\u{1F600}@1'];
    expect(pluginRows(list)).toEqual(expected);
    expect(pluginRows([...list].reverse())).toEqual(expected);
  });

  it('ändert die übergebene Liste nicht', () => {
    const plugins = [{ id: 'b', version: '1' }, { id: 'a', version: '1' }];
    stampMeta({ ...BASE, plugins });
    expect(plugins.map((p) => p.id)).toEqual(['b', 'a']);
  });

  it('eine geänderte Umgebung ändert die Zeile an dieser Stelle', () => {
    expect(rows({ ...BASE, obsidianLang: 'de' })).not.toEqual(rows(BASE));
  });
});
