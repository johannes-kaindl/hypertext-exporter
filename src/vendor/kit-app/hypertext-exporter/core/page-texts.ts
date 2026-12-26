// vendored from obsidian-kit@0.171.2, src/apps/hypertext-exporter/core/page-texts.ts — do not hand-edit; re-vendor via tools/sync-kit.sh
// Feste Tabelle der Texte, die die Seite selbst setzt, je `lang` der Bauanleitung (Bauplan Global Constraints, Spec 10.10).
// Nie aus der Obsidian-Sprache: gleiche Dateien ergeben dieselbe Seite, egal wie Obsidian eingestellt ist.
import type { Recipe } from './types';

export interface MediaTexts {
  notEmbedded: string;
  remoteSkipped: string;
  remoteSkippedMedia: string;
  later: string;
  fallbackName: string;
}

/** Texte des Werkzeug-Blocks (Suche und Aufklapp-Helfer, Spec 10.5); `{n}` in `countMany` ist die Zahl der Bereiche mit Treffer. */
export interface SearchTexts {
  label: string;
  clear: string;
  expandAll: string;
  collapseAll: string;
  countNone: string;
  countOne: string;
  countMany: string;
}

/** Texte zum Zustandsraster (Spec 10.12): Klappe um die Tabelle und der Anfang der Beschreibung der Grafik. */
export interface GridTexts {
  asTable: string;
  summary: (rows: number, columns: number) => string;
}

export interface PageTexts {
  grid: GridTexts;
  /** Sprunglink am Seitenanfang, Ziel `#inhalt`. */
  skipLink: string;
  /** Überschrift des Inhaltsverzeichnisses in der Navigation. */
  tocHeading: string;
  /** Kopf der ersten Spalte jeder Übersicht (der Titel der Notiz). */
  overviewTitle: string;
  media: MediaTexts;
  search: SearchTexts;
}

export type PageLang = Recipe['lang'];

export const PAGE_TEXTS: Record<PageLang, PageTexts> = {
  en: {
    skipLink: 'Skip to content',
    tocHeading: 'Contents',
    overviewTitle: 'Title',
    grid: { asTable: 'As a table', summary: (rows, columns) => `State grid, ${rows} rows and ${columns} columns.` },
    search: { label: 'Search', clear: 'Clear', expandAll: 'Expand all', collapseAll: 'Collapse all', countNone: 'No matches', countOne: '1 match', countMany: '{n} matches' },
    media: {
      notEmbedded: 'Not embedded:',
      remoteSkipped: 'Image from the web, not included:',
      remoteSkippedMedia: 'Media from the web, not included:',
      later: 'Not embedded in this version:',
      fallbackName: 'file',
    },
  },
  de: {
    skipLink: 'Zum Inhalt',
    tocHeading: 'Inhalt',
    overviewTitle: 'Titel',
    grid: { asTable: 'Als Tabelle', summary: (rows, columns) => `Zustandsraster, ${rows} Zeilen und ${columns} Spalten.` },
    search: { label: 'Suchen', clear: 'Leeren', expandAll: 'Alles aufklappen', collapseAll: 'Alles zuklappen', countNone: 'Keine Treffer', countOne: 'Ein Treffer', countMany: '{n} Treffer' },
    media: {
      notEmbedded: 'Nicht eingebettet:',
      remoteSkipped: 'Bild aus dem Netz, nicht enthalten:',
      remoteSkippedMedia: 'Aus dem Netz, nicht enthalten:',
      later: 'In dieser Version nicht eingebettet:',
      fallbackName: 'Datei',
    },
  },
};
