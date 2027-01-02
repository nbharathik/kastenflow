// What a slide's picture is kept under: a name worked out from all that is drawn, and from nothing else. A slide that changed has another
// name and is drawn again; the others keep theirs. Notes and comments are not in a picture, so they are not in its name either.

import { type Deck, type Slide, picturePaths, referencesVersion } from "@kasten-slides/wasm";

/** Raised when the same slide would be drawn into another picture than before. 2: Macs and Linux had what is placed on a slide at a wrong size, and its pictures were missing. */
const DRAWN_AS = 2;

/** The widths pictures are made in, in pixels. A few, so that a pane made a little wider goes on with the pictures there are. */
const WIDTHS = [480, 960] as const;

/** The width of the picture for a space of `room` CSS pixels on this screen. */
export function widthFor(room: number): number {
  const pixels = room * Math.min(2, globalThis.devicePixelRatio || 1);
  return WIDTHS.find((width) => width >= pixels) ?? WIDTHS[WIDTHS.length - 1]!;
}

/** Two sums over a text, together long enough that two of a vault's slides do not share them. */
export function sumOf(text: string): string {
  let a = 0x811c9dc5;
  let b = 0x01000193;
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i);
    a = Math.imul(a ^ c, 0x01000193);
    b = Math.imul(b ^ c, 0x5bd1e995) ^ (b >>> 15);
  }
  return `${(a >>> 0).toString(36)}${(b >>> 0).toString(36)}${text.length.toString(36)}`;
}

/** What of a slide is not in its picture. */
const UNSEEN = new Set(["notes", "comments", "transition", "tags", "hidden", "backup", "access", "origin", "talk"]);

interface Seen {
  text: string;
  sum: string;
  cites: boolean;
  /** What it was named before, by what the deck round it was then. */
  named: Map<string, PictureKey>;
}

const slides = new WeakMap<Slide, Seen>();
function seenOf(slide: Slide): Seen {
  let seen = slides.get(slide);
  if (!seen) {
    const text = JSON.stringify(Object.entries(slide).filter(([name]) => !UNSEEN.has(name)));
    slides.set(slide, (seen = { text, sum: sumOf(text), cites: text.includes('"type":"citation"'), named: new Map() }));
  }
  return seen;
}

const themes = new WeakMap<object, { sum: string; text: string }>();
function themeOf(theme: Deck["theme"]): { sum: string; text: string } {
  let known = themes.get(theme);
  if (!known) {
    const text = JSON.stringify(theme);
    themes.set(theme, (known = { sum: sumOf(text), text }));
  }
  return known;
}

/** The pictures a slide shows, its layout's and its master's too. */
function picturesOn(deck: Deck, slide: Slide): string[] {
  const layouts = (deck.theme.layouts ?? []).filter((layout) => layout.name === slide.layout);
  return picturePaths({ ...deck, slides: [slide], archive: [], theme: { ...deck.theme, layouts } });
}

const orders = new WeakMap<Deck, string>();
/** What all slides of a deck say, for what depends on all of them. */
function orderOf(deck: Deck): string {
  let sum = orders.get(deck);
  if (sum === undefined) orders.set(deck, (sum = sumOf(JSON.stringify(deck.slides.map((slide) => slide.elements)))));
  return sum;
}

const sectionAt = (deck: Deck, index: number): string => {
  const titles = new Map((deck.sections ?? []).map((section) => [section.startsAt, section.title]));
  for (let at = index; at >= 0; at--) {
    const title = titles.get(deck.slides[at]!.id);
    if (title !== undefined) return title;
  }
  return "";
};

export interface PictureKey {
  key: string;
  /** Whether the picture may be kept for the next start: not one that hangs on what is only known in this run. */
  lasting: boolean;
}

/** What the person's own maths commands stand under among the stamps. */
export const MATHS = "maths";

/** What each picture file is now, to tell a file that was changed under the same path; null while that is not known. */
export type Stamps = ReadonlyMap<string, string> | null;

/** The name of the picture of slide `index`, `width` pixels wide; null while the picture files on the slide are not known. */
export function pictureKey(deck: Deck, index: number, width: number, stamps: Stamps, today = new Date().toDateString()): PictureKey | null {
  const slide = deck.slides[index];
  if (!slide) return null;
  const theme = themeOf(deck.theme);
  const seen = seenOf(slide);
  const { present, size } = deck;
  // What the slide takes from the deck round it, and only where it says so: a slide added at the front does not renew a deck without numbers.
  const has = (field: string) => seen.text.includes(`"field":"${field}"`) || theme.text.includes(`"field":"${field}"`);
  const numbered = seen.text.includes('"field":"slideNumber"') || (present.slideNumbers && has("slideNumber"));
  const place = deck.slides.filter((one) => !one.hidden || one === slide);
  const round = JSON.stringify([
    DRAWN_AS,
    width,
    size,
    theme.sum,
    present.slideNumbers,
    present.headerFooter ?? null,
    (present.fonts ?? []).map((font) => sumOf(JSON.stringify(font))),
    numbered ? place.indexOf(slide) + 1 : 0,
    has("slideCount") ? place.length : 0,
    has("deckTitle") ? deck.title : "",
    has("sectionTitle") ? sectionAt(deck, index) : "",
    has("stepLabel") || seen.text.includes('"step-label"') ? present.stepLabel : "",
    present.headerFooter?.date || slide.footer?.date ? today : "",
    // Works are numbered in the order the whole deck cites them.
    seen.cites ? [referencesVersion(), orderOf(deck)] : 0,
  ]);
  const before = seen.named.get(round);
  if (before) return before;
  const pictures = picturesOn(deck, slide);
  // Formulas are written with the person's own commands, which are a file too.
  if (/"math"|"latex"/.test(seen.text)) pictures.push(MATHS);
  if (pictures.length > 0 && !stamps) return null;
  const files = pictures.map((path) => `${path} ${stamps?.get(path) ?? ""}`).join("\n");
  const made: PictureKey = { key: sumOf(`${round}${seen.sum}${files}`), lasting: !seen.cites };
  // A file can change under a slide that does not: with files the name is worked out again.
  if (pictures.length === 0) seen.named.set(round, made);
  return made;
}
