// The list a person sees: one row for each value that steps out and what it becomes, with the places it is at, and what is ticked.

import type { Slide } from "@kasten-slides/wasm";

import type { Find, Kind } from "./scan.ts";

/** One value on one element of one slide. */
export interface Place {
  /** The same as long as the value is on that element, so an exception is still one after a new look at the deck. */
  key: string;
  slide: string;
  find: Find;
}

export interface Row {
  key: string;
  kind: Kind;
  from: string;
  to: string;
  hex?: string;
  places: Place[];
}

/** What the person ticked or unticked, by the key of a place; a place that is not in it is ticked unless its element is locked. */
export type Ticks = ReadonlyMap<string, boolean>;

export const KINDS: readonly { kind: Kind; title: string }[] = [
  { kind: "font", title: "Fonts" },
  { kind: "size", title: "Sizes" },
  { kind: "color", title: "Colours" },
];

/** The rows of these slides, the value found in most places first. */
export function rowsOf(slides: readonly Slide[], found: ReadonlyMap<string, readonly Find[]>): Row[] {
  const rows = new Map<string, Row>();
  for (const slide of slides) {
    for (const find of found.get(slide.id) ?? []) {
      const from = find.from.toLowerCase();
      const key = JSON.stringify([find.kind, from, find.to]);
      let row = rows.get(key);
      if (!row) rows.set(key, (row = { key, kind: find.kind, from: find.from, to: find.to, ...(find.hex ? { hex: find.hex } : {}), places: [] }));
      row.places.push({ key: JSON.stringify([find.kind, from, find.to, slide.id, find.element]), slide: slide.id, find });
    }
  }
  return [...rows.values()].sort((a, b) => b.places.length - a.places.length);
}

export const isTicked = (ticks: Ticks, place: Place): boolean => ticks.get(place.key) ?? !place.find.locked;

export const tickedIn = (ticks: Ticks, places: readonly Place[]): Place[] => places.filter((place) => isTicked(ticks, place));

/** All, none or some of these places. */
export function tickOf(ticks: Ticks, places: readonly Place[]): boolean | "mixed" {
  const count = tickedIn(ticks, places).length;
  return count === 0 ? false : count === places.length ? true : "mixed";
}

/** The ticks after a press on the box of these places. A locked element is ticked only by its own box, never along with others. */
export function toggled(ticks: Ticks, places: readonly Place[]): Ticks {
  const open = places.filter((place) => !place.find.locked);
  const lot = open.length > 0 ? open : places;
  const on = tickOf(ticks, lot) !== true;
  const next = new Map(ticks);
  for (const place of on ? lot : places) next.set(place.key, on);
  return next;
}

/** The places of a row slide by slide, in the order of the deck. */
export function bySlide(places: readonly Place[]): { slide: string; places: Place[] }[] {
  const slides = new Map<string, Place[]>();
  for (const place of places) slides.set(place.slide, [...(slides.get(place.slide) ?? []), place]);
  return [...slides].map(([slide, list]) => ({ slide, places: list }));
}

const count = (n: number, one: string): string => `${n} ${one}${n === 1 ? "" : "s"}`;

/** "6 places on 3 slides". */
export const whereOf = (places: readonly Place[]): string => `${count(places.length, "place")} on ${count(new Set(places.map((place) => place.slide)).size, "slide")}`;
export const placesOf = (n: number): string => count(n, "place");
