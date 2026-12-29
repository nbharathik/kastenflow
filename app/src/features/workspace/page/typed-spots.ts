// The places somebody typed in, the latest first, for the key that goes back
// to them. In this window's memory only. No store in here: the store itself
// tells it of files that moved.

import { nowAt } from "../drafts";
import type { Place } from "../layout";

export interface TypedSpot {
  place: Place & { path: string };
  /** Where the caret was, in a page; null where there is no telling. */
  caret: number | null;
}

/** Places remembered. */
export const MOST_SPOTS = 10;
/** Typing this close to where it was before, in characters, is the same spot. */
export const NEAR = 600;

let spots: TypedSpot[] = [];
/** Which of them the key went to last; null once something was typed. */
let at: number | null = null;

const samePage = (a: TypedSpot, path: string) => nowAt(a.place.path) === nowAt(path);
const near = (a: number | null, b: number | null) => a === null || b === null || Math.abs(a - b) <= NEAR;

/** Something was typed at `spot`. */
export function typedAt(spot: TypedSpot): void {
  const same = spots.find((s) => samePage(s, spot.place.path) && near(s.caret, spot.caret));
  spots = [{ ...spot, caret: spot.caret ?? same?.caret ?? null }, ...spots.filter((s) => s !== same)].slice(0, MOST_SPOTS);
  at = null;
}

/** The next place to go to, coming from `here` (null: from anywhere else). It is the latest one, unless the
 * person is there: then the one before it, and round to the latest again after the oldest. Places for which
 * `there` says no are forgotten. */
export function nextSpot(here: { path: string; caret: number | null } | null, there: (path: string) => boolean): TypedSpot | "none" | "only" {
  const last = at === null ? undefined : spots[at];
  spots = spots.filter((s) => there(nowAt(s.place.path)));
  if (spots.length === 0) return "none";
  const isHere = (s: TypedSpot | undefined) => s !== undefined && here !== null && samePage(s, here.path) && near(s.caret, here.caret);
  const from = isHere(last) ? spots.indexOf(last!) : isHere(spots[0]) ? 0 : -1;
  if (from >= 0 && spots.length === 1) return "only";
  at = (from + 1) % spots.length;
  const spot = spots[at]!;
  return { ...spot, place: { ...spot.place, path: nowAt(spot.place.path) } };
}

/** Follows files that moved, by path. */
export function followTyped(moves: ReadonlyMap<string, string>): void {
  // Changed where they are, so that the one gone to last is still known.
  for (const spot of spots) {
    const to = moves.get(nowAt(spot.place.path));
    if (to !== undefined) spot.place = { ...spot.place, path: to };
  }
}

/** Forgets them all: another vault, or a test. */
export function forgetTyped(): void {
  spots = [];
  at = null;
}
