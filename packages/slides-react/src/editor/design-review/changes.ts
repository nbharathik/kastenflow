// What a new design changed, slide by slide, and the deck it is compared with. The deck as it was when the assistant was asked is kept in
// memory; what the person does meanwhile goes into it too (`advance`), so that a review shows, and takes back, only the assistant's work.
// Pure functions of decks.

import type { Deck, Slide } from "@kasten-slides/wasm";

import { MARKS_KEY } from "../agent/marks.ts";
import { compareDecks } from "../history/compare.ts";

/** One thing to look at: a slide that changed, or the deck's theme. */
export interface DesignRow {
  /** The slide's id, or `THEME`. */
  id: string;
  how: "theme" | "changed" | "added" | "removed";
  before: Slide | null;
  after: Slide | null;
}

export const THEME = "theme";

const bared = new WeakMap<Slide, Slide>();

/** The slide without what is not its design: the marks on an assistant's work, and the comments. */
function bare(slide: Slide): Slide {
  let found = bared.get(slide);
  if (!found) {
    const { [MARKS_KEY]: _marks, comments: _comments, ...rest } = slide as Slide & { [MARKS_KEY]?: unknown };
    found = rest as Slide;
    bared.set(slide, found);
  }
  return found;
}

const same = (a: unknown, b: unknown): boolean => a === b || JSON.stringify(a) === JSON.stringify(b);

/** Whether a slide is as it was, marks and comments aside. */
export const sameSlide = (a: Slide | null | undefined, b: Slide | null | undefined): boolean => a === b || (a != null && b != null && same(bare(a), bare(b)));

const slidesOf = (deck: Deck): Map<string, Slide> => new Map(deck.slides.map((slide) => [slide.id, slide]));

/** What is not the same in two versions of a deck: first the theme, then the slides in their order. */
export function designRows(before: Deck, after: Deck): DesignRow[] {
  if (before === after) return [];
  const [old, now] = [slidesOf(before), slidesOf(after)];
  // A change of theme is one thing to look at, not every slide of the deck.
  const plain = (deck: Deck): Deck => ({ ...deck, theme: after.theme, size: after.size, slides: deck.slides.map(bare) });
  const rows = compareDecks(plain(before), plain(after)).flatMap(({ id, how }): DesignRow[] => (how === "same" ? [] : [{ id, how, before: old.get(id) ?? null, after: now.get(id) ?? null }]));
  return same(before.theme, after.theme) ? rows : [{ id: THEME, how: "theme", before: before.slides[0] ?? null, after: after.slides[0] ?? null }, ...rows];
}

/** Whether the slides both versions have stand in another order. */
export function movedSlides(before: Deck, after: Deck): boolean {
  const [old, now] = [slidesOf(before), slidesOf(after)];
  const order = (deck: Deck, other: Map<string, Slide>): string => deck.slides.flatMap((slide) => (other.has(slide.id) ? [slide.id] : [])).join(" ");
  return order(before, now) !== order(after, old);
}

/**
 * The person changed the deck from `was` to `now` while the deck kept is `base`: their change goes into the kept deck wherever the assistant
 * had changed nothing. `touched` are the slides both of them changed, which stay in the kept deck as they were before the assistant.
 */
export function advance(base: Deck, was: Deck, now: Deck): { deck: Deck; touched: string[] } {
  if (base === was) return { deck: now, touched: [] };
  const [old, fresh] = [slidesOf(was), slidesOf(now)];
  const touched: string[] = [];
  const slides = base.slides.flatMap((slide): Slide[] => {
    const [a, b] = [old.get(slide.id), fresh.get(slide.id)];
    if (!a || a === b || sameSlide(a, b)) return [slide];
    if (!b) return sameSlide(slide, a) ? [] : [slide];
    if (sameSlide(slide, a)) return [b];
    touched.push(slide.id);
    return [slide];
  });
  const inOrder = same(base.slides.map((slide) => slide.id), was.slides.map((slide) => slide.id));
  const kept = new Map(slides.map((slide) => [slide.id, slide]));
  const placed = inOrder ? now.slides.flatMap((slide) => kept.get(slide.id) ?? []) : [...slides];
  // What has no place yet goes after the slide it follows: the slides the person made, and those only the kept deck has.
  const put = (from: Deck, wanted: (slide: Slide) => Slide | undefined): void =>
    from.slides.forEach((slide, i) => {
      const missing = placed.some((other) => other.id === slide.id) ? undefined : wanted(slide);
      if (missing) placed.splice(placed.findIndex((other) => other.id === from.slides[i - 1]?.id) + 1, 0, missing);
    });
  put(base, (slide) => kept.get(slide.id));
  put(now, (slide) => (old.has(slide.id) ? undefined : slide));
  const pick = <K extends keyof Deck>(key: K): Deck[K] => (same(base[key], was[key]) ? now[key] : base[key]);
  // The same look keeps its object, so that nothing is drawn again for it.
  const deck: Deck = { ...base, title: pick("title"), size: pick("size"), theme: pick("theme"), present: pick("present"), slides: placed };
  for (const key of ["sections", "archive"] as const) {
    const value = pick(key);
    if (value === undefined) delete deck[key];
    else Object.assign(deck, { [key]: value });
  }
  return { deck, touched };
}
