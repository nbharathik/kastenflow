// The gallery's order and its way through the grid, as pure functions: which
// items a search finds, the groups they stand in, and where an arrow key goes.

import type { GalleryItem } from "./sources";

/** The groups that come first, in this order; others follow as they come, and the person's own templates close the list. */
const FIRST = ["Track", "Plan", "Show"];
export const YOURS = "Yours";
export const ALL = "All";

type Found = Pick<GalleryItem, "name" | "summary" | "group" | "words">;

/** How well `item` answers the words typed: 0 is not at all. Every word has to be found somewhere. */
function score(item: Found, words: readonly string[]): number {
  const name = item.name.toLowerCase();
  const rest = `${item.group} ${item.words ?? ""} ${item.summary}`.toLowerCase();
  let total = 0;
  for (const word of words) {
    if (name.startsWith(word)) total += 4;
    else if (name.split(/\s+/).some((part) => part.startsWith(word))) total += 3;
    else if (name.includes(word)) total += 2;
    else if (rest.split(/[^\p{L}\p{N}]+/u).some((part) => part.startsWith(word))) total += 1;
    else return 0;
  }
  return total;
}

/** The items the words find, the closest first; all of them, in their order, without words. */
export function findItems<T extends Found>(items: readonly T[], query: string): T[] {
  const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  if (words.length === 0) return [...items];
  return items
    .map((item, at) => ({ item, at, score: score(item, words) }))
    .filter((one) => one.score > 0)
    .sort((a, b) => b.score - a.score || a.at - b.at)
    .map((one) => one.item);
}

export interface GalleryGroup<T> {
  name: string;
  items: T[];
}

/** The items by group, in the order the gallery lists the groups. */
export function groupItems<T extends Found>(items: readonly T[]): GalleryGroup<T>[] {
  const groups = new Map<string, T[]>();
  for (const item of items) groups.set(item.group, [...(groups.get(item.group) ?? []), item]);
  const place = (name: string) => (name === YOURS ? 99 : FIRST.includes(name) ? FIRST.indexOf(name) : FIRST.length);
  return [...groups].map(([name, list]) => ({ name, items: list })).sort((a, b) => place(a.name) - place(b.name));
}

export type Step = "left" | "right" | "up" | "down";

/**
 * Where a step goes from the item `at` (counted through all groups) when each
 * group's cards stand in rows of `columns`. Left and right run on through the
 * rows; up and down keep the column, as far as the row there reaches. The
 * ends hold.
 */
export function stepFrom(sizes: readonly number[], columns: number, at: number, step: Step): number {
  const count = sizes.reduce((sum, size) => sum + size, 0);
  if (count === 0) return -1;
  if (at < 0) return 0;
  if (step === "left") return Math.max(0, at - 1);
  if (step === "right") return Math.min(count - 1, at + 1);
  const rows: { start: number; length: number }[] = [];
  let start = 0;
  for (const size of sizes) {
    for (let from = 0; from < size; from += columns) rows.push({ start: start + from, length: Math.min(columns, size - from) });
    start += size;
  }
  const row = rows.findIndex((one) => at < one.start + one.length);
  const next = rows[row + (step === "up" ? -1 : 1)];
  if (!next) return at;
  return next.start + Math.min(at - rows[row]!.start, next.length - 1);
}
