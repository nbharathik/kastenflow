// Finding slides of every deck by their words: what a slide says, made ready to be searched, and the search itself.

import type { Deck, Slide } from "@kasten-slides/wasm";

import type { DeckInfo } from "../decks-host.ts";
import { titleElement } from "../outline/titles.ts";

/** A slide of a deck that was read, ready to be found. */
export interface FoundSlide {
  /** Names the slide among those of all decks. */
  key: string;
  deck: DeckOfSlides;
  slide: Slide;
  /** Its place in its deck, from 1; its place in the archive for a slide put aside. */
  number: number;
  archived: boolean;
  /** Its title as people read it, or "Slide 4" for a slide with none. */
  title: string;
  /** Its own title, folded; empty when it has none. */
  heading: string;
  /** Everything it says, its title and its deck's title too, folded. */
  words: string;
}

/** A deck that was read, with its slides. */
export interface DeckOfSlides {
  info: DeckInfo;
  deck: Deck;
  slides: FoundSlide[];
}

/** Words as they are compared: small letters without their accents, one space between words. */
export const fold = (text: string): string => text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/\s+/g, " ").trim();

/** The fields whose value is words that a slide shows, or that say what is on it. */
const SAYS = new Set(["alt", "body", "caption", "categories", "code", "footer", "label", "latex", "name", "notes", "text", "title", "tokens", "url"]);
/** What is not the slide's own words: its looks, and where it or a part of it came from. */
const SKIPS = new Set(["comments", "extra", "generator", "origin", "pptx", "source", "style", "stepFx", "stepStates", "xml"]);

function collect(value: unknown, says: boolean, into: string[]): void {
  if (typeof value === "string") {
    if (says && value !== "") into.push(value);
  } else if (Array.isArray(value)) {
    for (const item of value) collect(item, says, into);
  } else if (value !== null && typeof value === "object") {
    const { paragraphs } = value as { paragraphs?: unknown };
    if (Array.isArray(paragraphs)) {
      // The runs of a paragraph are one line: a word may be set in two looks.
      for (const paragraph of paragraphs as { runs?: { t?: unknown }[] }[]) into.push((paragraph.runs ?? []).map((run) => (typeof run.t === "string" ? run.t : "")).join(""));
      return;
    }
    for (const [key, inner] of Object.entries(value)) if (!SKIPS.has(key)) collect(inner, SAYS.has(key), into);
  }
}

/** Everything a slide says: titles, text, tables, charts, code, what pictures are described as, and its notes. */
export function slideWords(slide: Slide): string {
  const into: string[] = [];
  collect(slide, false, into);
  return into.join(" ");
}

function titleOf(slide: Slide): string {
  const element = titleElement(slide);
  const lines = element ? element.text.paragraphs.map((paragraph) => paragraph.runs.map((run) => run.t).join("")) : [];
  return (lines.join(" ").trim() || slide.access?.title?.trim()) ?? "";
}

/** One slide of `deck`, made ready to be found. */
export function indexSlide(deck: DeckOfSlides, slide: Slide, number: number, archived = false): FoundSlide {
  const title = titleOf(slide);
  return {
    key: `${deck.info.id}\n${slide.id}`,
    deck,
    slide,
    number,
    archived,
    title: title || `Slide ${number}`,
    heading: fold(title),
    words: fold(`${title} ${slideWords(slide)} ${deck.info.title}`),
  };
}

/** The decks as they are listed: the one changed last first, then by title. */
export const recentFirst = (a: DeckInfo, b: DeckInfo): number => (b.modified ?? 0) - (a.modified ?? 0) || a.title.localeCompare(b.title);

/**
 * The slides that hold every word of `query`, those with the words in their title first, then those of the decks changed last. An empty
 * query gives the slides of every deck, without the ones put aside.
 */
export function findSlides(decks: readonly DeckOfSlides[], query: string): FoundSlide[] {
  const wanted = fold(query).split(" ").filter(Boolean);
  const all = [...decks].sort((a, b) => recentFirst(a.info, b.info)).flatMap((deck) => deck.slides);
  if (wanted.length === 0) return all.filter((slide) => !slide.archived);
  // Three heaps, so that the order of the decks is kept in each: all words in the title, some, none.
  const heaps: [FoundSlide[], FoundSlide[], FoundSlide[]] = [[], [], []];
  for (const slide of all) {
    if (!wanted.every((word) => slide.words.includes(word))) continue;
    const inTitle = wanted.filter((word) => slide.heading.includes(word)).length;
    heaps[inTitle === wanted.length ? 0 : inTitle > 0 ? 1 : 2].push(slide);
  }
  return heaps.flat();
}

const originKey = (deckId: string, slide: string): string => `${deckId}\n${slide}`;

/** Which decks hold a slide taken from which: the titles by the slide it was taken from (see `usedIn`). */
export function usesOf(decks: readonly { title: string; deck: Deck }[]): Map<string, string[]> {
  const uses = new Map<string, string[]>();
  for (const { title, deck } of decks) {
    for (const { origin } of deck.slides) {
      if (!origin) continue;
      const key = originKey(origin.deckId, origin.slide);
      const titles = uses.get(key) ?? [];
      if (!titles.includes(title)) uses.set(key, [...titles, title]);
    }
  }
  return uses;
}

/** The titles of the decks that have this slide already. */
export const usedIn = (uses: ReadonlyMap<string, string[]>, found: FoundSlide): readonly string[] => uses.get(originKey(found.deck.deck.id, found.slide.id)) ?? [];
