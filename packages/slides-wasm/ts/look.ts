// What the editor asks the engine about a deck's look: the themes as a gallery shows them, an accent that
// can be read, the font pairs, the ready-made parts, and the heights of a table's rows.

import { fontPairs as pairs, partKinds as kinds, purposes as talks, readableAccent as accent, tableFit as fit, themeCards as cards } from "../pkg/slides_wasm.js";
import type { Colors, Fonts, PartItem, PartKind, TableEl, Theme, ThemeCard } from "./generated/index.ts";
import { guard } from "./errors.ts";

let themes: ThemeCard[] | undefined;

/** The built-in themes in the order a gallery shows them: the designs with their dark versions, then the earlier ones. */
export function themeCards(): ThemeCard[] {
  return (themes ??= JSON.parse(guard(() => cards())) as ThemeCard[]);
}

/** What a new deck can be for: the name `NewDeckOptions.purpose` takes, and what a person reads. */
export interface Purpose {
  name: string;
  label: string;
}

let purposes: Purpose[] | undefined;

/** The purposes a new deck can start for, each with six to eight empty slides whose slots say what goes there. */
export function deckPurposes(): Purpose[] {
  return (purposes ??= JSON.parse(guard(() => talks())) as Purpose[]);
}

/** A colour as it can be used for a deck's accent: itself, or the nearest one that reads well on both backgrounds. Undefined when it is no `#rrggbb`. */
export function readableAccent(colors: Colors, wanted: string): string | undefined {
  return guard(() => accent(JSON.stringify(colors), wanted)) ?? undefined;
}

export interface FontPair {
  name: string;
  fonts: Fonts;
}

let fonts: FontPair[] | undefined;

/** The pairs of typefaces offered for a deck: one for headings, one for text, and one for code that goes with them. */
export function fontPairs(): FontPair[] {
  return (fonts ??= JSON.parse(guard(() => pairs())) as FontPair[]);
}

/** A ready-made part: what it is called, the most entries it holds, and the words it starts with. */
export interface PartSpec {
  part: PartKind;
  label: string;
  most: number;
  items: PartItem[];
}

let parts: PartSpec[] | undefined;

export function partKinds(): PartSpec[] {
  return (parts ??= JSON.parse(guard(() => kinds())) as PartSpec[]);
}

/** How a table is drawn in a box. */
export interface TableFit {
  /** The heights of the rows: each has room for its words, and they add up to the box's height, or to more when the words need it. */
  rows: number[];
  /** Whether a column holds figures, which stand at its right. */
  figures: boolean[];
}

interface Measured {
  theme: Theme;
  w: number;
  h: number;
  fit: TableFit;
}

/** The last answer for each table: a slide is drawn far more often than its table changes. */
const measured = new WeakMap<object, Measured>();

/** How a table is drawn in a box of `w` by `h`; undefined while the engine is not loaded. */
export function tableFit(theme: Theme, table: TableEl, w: number, h: number): TableFit | undefined {
  const kept = measured.get(table);
  if (kept && kept.theme === theme && kept.w === w && kept.h === h) return kept.fit;
  let made: TableFit;
  try {
    // A table with a field missing (an agent's slip, an older file) is drawn all the same.
    made = JSON.parse(fit(JSON.stringify(theme), JSON.stringify(table), w, h)) as TableFit;
  } catch {
    return undefined;
  }
  measured.set(table, { theme, w, h, fit: made });
  return made;
}
