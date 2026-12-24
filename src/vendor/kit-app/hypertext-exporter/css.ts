// vendored from obsidian-kit@0.164.9, src/apps/hypertext-exporter/css.ts — do not hand-edit; re-vendor via tools/sync-kit.sh
// Der Stil der App (Welle 42, aus hypertext-exporter@0.2.0 `styles.css` gehoben): die eigenen Regeln (Präfix ht-) und wortgleich HUB_CSS, STATUS_INDICATOR_CSS, SETTINGS_OVERVIEW_CSS, THEME_SETTINGS_CSS, RENDER_NOTE_CSS und SETTING_STATUS_CSS. Das Kit injiziert kein CSS:
// `styles.css` im Plugin ist die Kopie dieser Konstante (Verdrahtungstest dort). Reines Literal; nicht über den Index exportiert (sonst läge es doppelt in main.js).
export const HYPERTEXT_EXPORTER_CSS = `/* Hub-Tab-Leiste: HUB_CSS aus obsidian-kit, wortgleich (Kit-Vertrag). */
/* Hub-Tab-Leiste (obsidian-kit: buildHubInto). Die vier nummerierten Zutaten gehören
   zusammen — jede einzeln ist wirkungslos, s. Modulkopf von src/obsidian/hub.ts. */
.okit-hub-root { display: flex; flex-direction: column; height: 100%; overflow: hidden; }
.okit-hub-tabs {
  display: flex;
  flex-wrap: wrap;                 /* (1) erlaubt die zweite Zeile */
  gap: var(--size-2-1);
  flex: 0 0 auto;
  border-bottom: 1px solid var(--background-modifier-border);
}
/* Selektor button.okit-hub-tab (0,1,1) statt .okit-hub-tab (0,1,0): Obsidians 'button'-Regel (0,1,1) malte sonst den Knopfgrund in die Leiste. So stark wie Obsidians 'button:focus-visible'
   und später im Stylesheet, hebt box-shadow: none auch dessen Fokusring auf; darum setzt die Regel 'button.okit-hub-tab:focus-visible' ihn unten selbst. */
button.okit-hub-tab {
  display: flex;
  flex: 1 1 auto;                  /* (2) Basis = Inhaltsbreite, sonst bricht nichts um */
  min-width: 0;                    /* (3) hebt min-width:auto auf, sonst sprengt ein langes Label die Zeile */
  align-items: center;
  justify-content: center;
  gap: var(--size-4-1);
  padding: var(--size-2-3) var(--size-4-2);
  background: transparent;
  border: none;
  border-bottom: 2px solid transparent;
  border-radius: 0;
  box-shadow: none;
  color: var(--text-muted);
  cursor: pointer;
}
.okit-hub-tab-label {              /* (4) ohne eigenes Label-Element kann nichts ellipsieren */
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.okit-hub-tab-icon { display: inline-flex; flex: 0 0 auto; }
/* Option iconOnlyBelow (seit Welle 40): unter der Breite zeigt jeder Tab nur das Icon; das Label-Element ist weg, der Name steht im aria-label am Tab. */
.okit-hub-tabs.is-icon-only .okit-hub-tab-label { display: none; }
.okit-hub-tabs.is-icon-only .okit-hub-tab { min-width: calc(var(--size-4-10) + var(--size-4-1)); padding-inline: var(--size-4-2); }   /* 44 px Tippfläche */
button.okit-hub-tab:hover { color: var(--text-normal); background: var(--background-modifier-hover); }
button.okit-hub-tab:focus-visible { box-shadow: 0 0 0 3px var(--background-modifier-border-focus); }
button.okit-hub-tab.is-active { color: var(--text-normal); border-bottom-color: var(--interactive-accent); }
/* Menü-Modus (Option overflow "menu", seit 0.107.0): die Leiste bleibt einzeilig, was nicht passt, liegt hinter dem Knopf.
   Die Tabs behalten Flex-Basis auto und dürfen nur schrumpfen, wenn ein einzelner Tab breiter ist als die Zeile (dann kürzt das Label-Span). is-measuring
   zwingt die natürliche Breite, mit der das Skript misst; is-overflow nimmt einen Tab aus der Zeile, er bleibt über das Menü erreichbar. */
.okit-hub-bar {
  display: flex;
  align-items: stretch;
  flex: 0 0 auto;
  border-bottom: 1px solid var(--background-modifier-border);
}
.okit-hub-bar > .okit-hub-tabs {
  flex: 1 1 auto;
  min-width: 0;
  flex-wrap: nowrap;
  gap: 0;
  border-bottom: none;
}
.okit-hub-bar > .okit-hub-tabs.is-measuring .okit-hub-tab { flex: 0 0 auto; }
.okit-hub-tab.is-overflow { display: none; }
button.okit-hub-more {
  display: flex;
  flex: 0 0 auto;
  align-items: center;
  justify-content: center;
  min-width: calc(var(--size-4-10) + var(--size-4-1));
  padding: var(--size-2-3) var(--size-4-2);
  background: transparent;
  border: none;
  border-bottom: 2px solid transparent;
  border-radius: 0;
  box-shadow: none;
  color: var(--text-muted);
  cursor: pointer;
}
button.okit-hub-more:hover { color: var(--text-normal); background: var(--background-modifier-hover); }
button.okit-hub-more.is-hidden { display: none; }
.okit-hub-content { flex: 1 1 auto; min-height: 0; position: relative; overflow: hidden; }
.okit-hub-panel { height: 100%; overflow: auto; }
.okit-hub-panel.is-hidden { display: none; }

/* Status-Indikator: STATUS_INDICATOR_CSS aus obsidian-kit, wortgleich. */
.okit-status { display: flex; gap: var(--size-2-2); align-items: center; font-size: var(--font-ui-small); color: var(--text-muted); }
.okit-status-icon { display: inline-flex; align-items: center; }
.okit-status-icon svg { width: 14px; height: 14px; }
.okit-status.is-ok .okit-status-icon { color: var(--text-success); }
.okit-status.is-error .okit-status-icon { color: var(--text-error); }
.okit-status.is-warning .okit-status-icon { color: var(--text-warning); }
.okit-status.is-checking .okit-status-icon svg { animation: okit-status-spin 1.2s linear infinite; }
@keyframes okit-status-spin { from { transform: rotate(0deg); } to { transform: rotate(360deg); } }
@media (prefers-reduced-motion: reduce) { .okit-status.is-checking .okit-status-icon svg { animation: none; } }

/* Einstellungsseite aus Bereichen: Warnzeile unter der Schwelle, SETTINGS_OVERVIEW_CSS aus obsidian-kit, wortgleich. */
.okit-overview-warning .okit-status { font-size: var(--font-ui-medium); color: var(--text-normal); }
.okit-overview-jump { cursor: var(--cursor-link); }
.okit-overview-jump:focus-visible { box-shadow: 0 0 0 2px var(--background-modifier-border-focus); border-radius: var(--radius-s); }
.okit-overview-jump .setting-item-control { flex: 0 0 auto; gap: var(--size-4-2); }
.okit-overview-value { color: var(--text-muted); font-size: var(--font-ui-small); max-width: 9em; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.okit-overview-chevron { display: flex; color: var(--text-muted); }
.okit-overview-jump .okit-status-label { position: absolute; width: 1px; height: 1px; margin: -1px; padding: 0; border: 0; overflow: hidden; white-space: nowrap; }
.setting-item.okit-overview-jump { align-items: center; }
.is-phone .modal .setting-item.okit-overview-jump { flex-direction: row; align-items: center; }
.is-phone .modal .setting-item.okit-overview-jump .setting-item-info { flex: 1 1 0; min-width: 0; }
.is-phone .modal .setting-item.okit-overview-jump .setting-item-control { width: auto; justify-content: flex-end; }

/* Theme-Einstellungen: THEME_SETTINGS_CSS aus obsidian-kit, wortgleich. */
.okit-theme-setting, .okit-theme-css-setting { flex-wrap: wrap; }
.okit-theme-setting > .setting-item-info { flex: 1 1 0; }
.okit-theme-setting > .setting-item-control { flex: 0 1 auto; }
.okit-theme-css-setting > .setting-item-control { flex: 1 1 100%; justify-content: flex-start; }
.okit-theme-css-textarea { width: 100%; min-height: 8em; font-family: var(--font-monospace); }
.okit-theme-warnings { flex: 1 1 100%; display: flex; flex-direction: column; gap: var(--size-4-1); margin-top: var(--size-4-1); }
.okit-theme-warnings:empty { display: none; }
.okit-theme-warning .okit-status-label { overflow-wrap: anywhere; }

/* Statuszeilen unter Einstellungen: SETTING_STATUS_CSS aus obsidian-kit (setting-status.ts), wortgleich (Kit-Vertrag). */
.okit-setting-status-host { flex-wrap: wrap; }
.okit-setting-status-host > .setting-item-info { flex: 1 1 12em; }
.okit-setting-status-host > .setting-item-control { flex: 0 1 auto; margin-inline-start: auto; }
.okit-setting-status { flex: 1 1 100%; display: flex; flex-direction: column; gap: var(--size-4-1); margin-top: var(--size-4-1); }
.okit-setting-status:empty { display: none; }
.okit-setting-status .okit-status-label { overflow-wrap: anywhere; }

/* Hypertext Exporter (Präfix ht-): nur Obsidian-Theme-Variablen, UI-STANDARD §3. */
.ht-hub-view.view-content { padding: 0; }
.ht-panel { display: flex; flex-direction: column; gap: var(--size-4-4); padding: var(--size-4-4); }
.ht-field { display: flex; flex-direction: column; gap: var(--size-2-2); }
.ht-field label, .ht-label { font-size: var(--font-ui-small); color: var(--text-normal); }
.ht-field input, .ht-field select { width: 100%; }
.ht-info { font-size: var(--font-ui-smaller); color: var(--text-muted); }
.ht-actions { display: flex; gap: var(--size-4-2); }
.ht-empty { padding: var(--size-4-8) var(--size-4-4); text-align: center; color: var(--text-muted); }
.ht-empty-title { margin: 0 0 var(--size-2-2); color: var(--text-normal); font-weight: var(--font-semibold); }
.ht-findings-summary { font-size: var(--font-ui-small); color: var(--text-muted); }
.ht-findings { list-style: none; margin: 0; padding: 0; }
.ht-finding { display: flex; flex-direction: column; gap: var(--size-2-2); padding: var(--size-4-2) 0; border-bottom: 1px solid var(--background-modifier-border); }
.ht-finding:last-child { border-bottom: none; }
.ht-finding-message { color: var(--text-normal); overflow-wrap: anywhere; }
.ht-finding-meta { display: flex; flex-wrap: wrap; gap: var(--size-2-3) var(--size-4-2); font-size: var(--font-ui-smaller); color: var(--text-muted); }
.ht-finding-note { overflow-wrap: anywhere; }

/* Notiz-Host des Zeichners: RENDER_NOTE_CSS aus obsidian-kit (render-note.ts), wortgleich (Kit-Vertrag). */
.okit-render-note-host { position: fixed; left: 0; top: 0; width: var(--okit-render-width, 800px); opacity: 0; pointer-events: none; z-index: -1; }
/* Kit: MODAL_TITLE_CSS (src/obsidian/confirm.ts). */
body:not(.is-phone) .okit-titled-modal .modal-title { padding-inline-end: var(--size-4-8); }
body.is-phone .okit-titled-modal .modal-title { padding-inline: var(--size-4-16); white-space: normal; text-overflow: clip; overflow-wrap: anywhere; }
`;
