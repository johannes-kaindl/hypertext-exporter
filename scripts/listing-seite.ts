/**
 * Die Seiten-Haelfte von `listing.ts`: alles, was an der **exportierten HTML-Datei** in headless Chrome geschieht. Kein Obsidian-Aufruf,
 * damit sich dieser Teil auch ohne Obsidian gegen eine exportierte Seite fahren laesst. Die Seite wird nicht veraendert: Rollen, Klicken,
 * Tippen, dunkles Farbschema und (am Telefon) abgeschaltetes Skript sind Dinge, die ein Leser genauso hat.
 */
import type { Cdp } from "../../../tools/obsidian-cdp/cdp.js";
import type { Motiv } from "../../../tools/obsidian-cdp/listing.js";
import type { Schritt } from "../../../tools/obsidian-cdp/sequenz.js";
import type { Rect } from "../../../tools/obsidian-cdp/shot.js";

export const SUCHWORT = "lemon";
export const REZEPT = "Lemon cake";
/** Fenstermass der Clip-Sequenz, beide Haelften. 392 hoch: Obsidian bricht das Rezept in zwei Zeilen um, die unter 385 herausragen. */
export const SEQUENZ = { name: "ordner-zu-seite", breite: 800, hoehe: 392, dichte: 2 };
export const TELEFON: Rect = { x: 0, y: 0, width: 440, height: 956 };

const sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));
const q = (wert: unknown): string => JSON.stringify(wert);

/** JS-Ausdruck fuer das `<details>` mit diesem Titel (Gruppe, Notiz oder gefalteter Kasten). */
const bereich = (titel: string): string =>
  `[...document.querySelectorAll("details")].find((d) => d.querySelector(":scope > summary")?.textContent.trim() === ${q(titel)})`;
const titelVon = (titel: string): string => `${bereich(titel)}?.querySelector(":scope > summary")`;
const zeileVon = (titel: string): string => `${bereich(titel)}?.querySelector("p")`;

/** Ausschnitt eines Elements im Fenster; wirft mit `was`, wenn es das Element nicht gibt, es unsichtbar ist oder aus dem Fenster ragt. */
export async function imFenster(c: Cdp, ausdruck: string, was: string): Promise<Rect> {
  const r = await c.evaluate<Rect | { grund: string }>(`
    const e = ${ausdruck};
    if (!e) return { grund: "gibt es nicht" };
    if (!e.checkVisibility()) return { grund: "ist nicht sichtbar" };
    const r = e.getBoundingClientRect();
    if (r.width < 2 || r.height < 2) return { grund: "hat keine Flaeche" };
    if (r.left < -1 || r.top < -1 || r.right > window.innerWidth + 1 || r.bottom > window.innerHeight + 1) {
      return { grund: "ragt aus dem Fenster (" + [r.left, r.top, r.right, r.bottom].map(Math.round).join(", ") + " in " + window.innerWidth + " x " + window.innerHeight + ")" };
    }
    return { x: r.x, y: r.y, width: r.width, height: r.height };
  `);
  if ("grund" in r) throw new Error(`${was} ${r.grund}`);
  return r;
}

/** Die Seite neu laden: Fenstermass, dunkles Schema, auf Wunsch ohne Skript (so zeigt sie die Dateien-App am iPhone). */
export async function ladeSeite(c: Cdp, o: { breite: number; hoehe: number; skript: boolean; mobil?: boolean }): Promise<Rect> {
  await c.send("Emulation.setDeviceMetricsOverride", { width: o.breite, height: o.hoehe, deviceScaleFactor: 1, mobile: o.mobil === true });
  await c.send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-color-scheme", value: "dark" }] });
  // Rollbalken wie unter macOS ueberlagernd: sonst springt die Breite, sobald die Seite laenger wird als das Fenster.
  await c.send("Emulation.setScrollbarsHidden", { hidden: true });
  await c.send("Emulation.setScriptExecutionDisabled", { value: !o.skript });
  await c.send("Page.reload");
  await sleep(500);
  let bereit = false;
  for (let i = 0; i < 50 && !bereit; i++) {
    bereit = await c.evaluate<boolean>(`return document.readyState === "complete" && !!document.querySelector("main#inhalt");`).catch(() => false);
    if (!bereit) await sleep(200);
  }
  if (!bereit) throw new Error("die Seite wurde in Chrome nicht fertig geladen (main#inhalt fehlt)");
  await c.evaluate(`window.scrollTo(0, 0); return true;`);
  const suche = await c.evaluate<boolean>(`return document.getElementById("werkzeug")?.checkVisibility() === true;`);
  if (suche !== o.skript) throw new Error(o.skript ? "die Suchzeile der Seite erscheint nicht" : "die Suchzeile steht trotz abgeschalteten Skripts da");
  return { x: 0, y: 0, width: o.breite, height: o.hoehe };
}

/** Bereiche wie ein Leser aufklappen (Klick auf den Titel); wirft, wenn einer fehlt oder nicht aufgeht. */
export async function aufklappen(c: Cdp, titel: readonly string[]): Promise<void> {
  for (const t of titel) {
    const offen = await c.evaluate<boolean | null>(`
      const d = ${bereich(t)};
      if (!d) return null;
      if (!d.open) d.querySelector(":scope > summary").click();
      return d.open;
    `);
    if (offen === null) throw new Error(`der Bereich "${t}" fehlt auf der Seite`);
    if (!offen) throw new Error(`der Bereich "${t}" geht nicht auf`);
  }
  await sleep(300);
}

/** So rollen, dass das Element `rand` Pixel unter der Oberkante steht; wirft, wenn die Seite dafuer zu kurz ist. */
async function rolleZu(c: Cdp, ausdruck: string, was: string, rand = 16): Promise<void> {
  const oben = await c.evaluate<number | null>(`
    const e = ${ausdruck};
    if (!e) return null;
    window.scrollTo(0, Math.max(0, e.getBoundingClientRect().top + window.scrollY - ${rand}));
    return e.getBoundingClientRect().top;
  `);
  if (oben === null) throw new Error(`${was} fehlt auf der Seite`);
  if (Math.abs(oben - rand) > 1.5) throw new Error(`${was} laesst sich nicht an den oberen Rand rollen (steht bei ${Math.round(oben)} statt ${rand}): Fenster niedriger waehlen`);
  await sleep(300);
}

export interface SuchBefund { suchfeld: Rect; zahl: Rect; titel: Rect; zeile: Rect }

/** Genau ein Treffer, das Rezept offen, und Suchfeld, Trefferzahl, Titel und erste Zeile ganz im Fenster. */
export async function pruefeSuche(c: Cdp): Promise<SuchBefund> {
  const zahl = await c.evaluate<string>(`return document.getElementById("werkzeug--zahl")?.textContent.trim() ?? "";`);
  if (zahl !== "1 match") throw new Error(`"${SUCHWORT}" hat nicht genau einen Treffer (die Seite sagt "${zahl}")`);
  const wert = await c.evaluate<string>(`return document.getElementById("suche")?.value ?? "";`);
  if (wert !== SUCHWORT) throw new Error(`im Suchfeld steht "${wert}" statt "${SUCHWORT}"`);
  if (!(await c.evaluate<boolean>(`return ${bereich(REZEPT)}?.open === true;`))) throw new Error(`das Rezept "${REZEPT}" ist nach der Suche nicht offen`);
  return {
    suchfeld: await imFenster(c, `document.getElementById("suche")`, "das Suchfeld"),
    zahl: await imFenster(c, `document.getElementById("werkzeug--zahl")`, "die Trefferzahl"),
    titel: await imFenster(c, titelVon(REZEPT), `der Titel "${REZEPT}"`),
    zeile: await imFenster(c, zeileVon(REZEPT), `die erste Zeile von "${REZEPT}"`),
  };
}

async function feldFokussieren(c: Cdp): Promise<void> {
  if (!(await c.evaluate<boolean>(`const i = document.getElementById("suche"); i?.focus(); return !!i && document.activeElement === i;`))) throw new Error("das Suchfeld fehlt oder nimmt keinen Fokus");
}

/** Die Schritte der Seiten-Haelfte im Clip: Feld anklicken, Wort Zeichen fuer Zeichen tippen. */
export function seitenSchritte(c: Cdp): Schritt[] {
  return [
    { key: "Field", kind: "key", target: "suchfeld", halt: 0.4, aktion: () => feldFokussieren(c) },
    { key: SUCHWORT, kind: "text", target: "suchfeld", halt: 1 },
  ];
}

const ABSATZ = "main#inhalt p";
const ZELLE = "main#inhalt td";

async function zustandErgebnis(c: Cdp): Promise<void> {
  await aufklappen(c, ["Baking", REZEPT]);
  await rolleZu(c, `document.querySelector("main#inhalt h1")`, "der Titel der Seite");
  await imFenster(c, zeileVon(REZEPT), `die erste Zeile von "${REZEPT}"`);
}

/** Am Telefon passt die Seite ins Fenster: kein Rollen. */
async function zustandErgebnisMobil(c: Cdp): Promise<void> {
  await aufklappen(c, ["Baking", REZEPT]);
  await imFenster(c, zeileVon(REZEPT), `die erste Zeile von "${REZEPT}"`);
}

async function zustandGeschlossen(c: Cdp): Promise<void> {
  for (const t of ["Baking", "Dinner"]) await imFenster(c, titelVon(t), `die Gruppe "${t}"`);
  if (await c.evaluate<boolean>(`return [...document.querySelectorAll("main#inhalt details")].some((d) => d.open);`)) throw new Error("ein Bereich steht schon offen");
}

async function zustandSuche(c: Cdp): Promise<void> {
  await feldFokussieren(c);
  await c.send("Input.insertText", { text: SUCHWORT });
  await sleep(500);
  await pruefeSuche(c);
}

async function zustandTabelle(c: Cdp): Promise<void> {
  await aufklappen(c, ["Dinner"]);
  await imFenster(c, `${bereich("Dinner")}?.querySelector("table")`, "die Uebersichtstabelle");
}

async function zustandTipp(c: Cdp): Promise<void> {
  await aufklappen(c, ["Baking", REZEPT]);
  await imFenster(c, titelVon("Grandma's tip"), "der gefaltete Tipp");
}

async function zustandBild(c: Cdp): Promise<void> {
  await aufklappen(c, ["Baking", REZEPT]);
  await imFenster(c, `${bereich(REZEPT)}?.querySelector("img")`, "das Kuchenbild");
}

async function zustandGericht(c: Cdp): Promise<void> {
  await aufklappen(c, ["Dinner", "Soup"]);
  await imFenster(c, zeileVon("Soup"), "die erste Zeile von \"Soup\"");
}

export interface SeitenMotiv {
  name: string;
  mobil: boolean;
  motiv: Motiv<Cdp>;
}

function still(name: string, hauptstelle: string, o: { breite: number; hoehe: number }, zustand: (c: Cdp) => Promise<void>): SeitenMotiv {
  return { name, mobil: false, motiv: { name, mobil: false, hauptstelle, async run(c) { const box = await ladeSeite(c, { ...o, skript: true }); await zustand(c); return box; } } };
}

/** Am Telefon: die Seite ohne Skript, wie in der Vorschau der Dateien-App (in Chrome nachgebildet, nicht WebKit). */
function telefon(name: string, hauptstelle: string, zustand: (c: Cdp) => Promise<void>): SeitenMotiv {
  return {
    name, mobil: true,
    motiv: { name, mobil: true, hauptstelle, async run(c) { await ladeSeite(c, { breite: TELEFON.width, hoehe: TELEFON.height, skript: false, mobil: true }); await zustand(c); return TELEFON; } },
  };
}

/** Die Kacheln stehen hoch genug, dass der jeweilige Inhalt ohne Rollen im Fenster liegt; die Ausschnitte waehlt clipwerk. */
export const SEITEN_MOTIVE: SeitenMotiv[] = [
  still("ergebnis", ABSATZ, { breite: 400, hoehe: 520 }, zustandErgebnis),
  still("nachher", ABSATZ, { breite: 390, hoehe: 520 }, zustandGeschlossen),
  still("suche", "#suche", { breite: 360, hoehe: 640 }, zustandSuche),
  still("kachel-tabelle", ZELLE, { breite: 390, hoehe: 640 }, zustandTabelle),
  still("kachel-tipp", ABSATZ, { breite: 390, hoehe: 640 }, zustandTipp),
  still("kachel-bild", ABSATZ, { breite: 390, hoehe: 800 }, zustandBild),
  telefon("ergebnis-mobil", ABSATZ, zustandErgebnisMobil),
  telefon("nachher-mobil", ABSATZ, zustandGeschlossen),
  telefon("bedienung-mobil", ABSATZ, zustandGericht),
  telefon("kachel-tabelle-mobil", ZELLE, zustandTabelle),
  telefon("kachel-tipp-mobil", ABSATZ, zustandTipp),
  telefon("kachel-bild-mobil", ABSATZ, zustandBild),
];
