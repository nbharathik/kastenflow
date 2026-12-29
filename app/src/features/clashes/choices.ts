// What was chosen where two versions of a page differ, apart from the dialog
// that asks: which places there are, what is still open, what is folded, and
// the answer the vault is given. Pure functions.

import type { ClashPart, ClashSide, ClashView } from "../../lib/vault/sync-types";
import { foldUnchanged, splitLines, type Piece } from "../review/diff";

/** One place to choose at: lines or a property that differ, or a whole file. */
export interface Place {
  /** Says which place it is by what it holds, so that a choice finds it again when the page was read anew. */
  key: string;
  part: Exclude<ClashPart, { kind: "same" }> | null;
  /** Whether both versions can stay. */
  both: boolean;
}

/** What was chosen, by `Place.key`. */
export type Choices = Readonly<Record<string, ClashSide>>;

/** The places of `view` in the order the vault asks for them. */
export function placesOf(view: ClashView): Place[] {
  if (view.kind === "file") return [{ key: JSON.stringify(["file", view.mineHash, view.theirsHash]), part: null, both: true }];
  const seen = new Map<string, number>();
  return view.parts.flatMap((part): Place[] => {
    if (part.kind === "same") return [];
    const what = JSON.stringify(part.kind === "field" ? [part.name, part.mine, part.theirs] : [part.mine, part.theirs]);
    // The same difference can be there twice.
    const nth = seen.get(what) ?? 0;
    seen.set(what, nth + 1);
    return [{ key: `${what}#${nth}`, part, both: part.kind === "lines" || part.both }];
  });
}

/** The choice at a place, if there is one that it can have. */
export function chosenAt(choices: Choices, place: Place): ClashSide | null {
  const side = choices[place.key];
  return side === undefined || (side === "both" && !place.both) ? null : side;
}

export const leftIn = (places: readonly Place[], choices: Choices): number => places.filter((place) => chosenAt(choices, place) === null).length;

/** The same choice everywhere. Where both cannot stay, what was chosen before stays. */
export const chooseAll = (places: readonly Place[], choices: Choices, side: ClashSide): Choices => ({
  ...choices,
  ...Object.fromEntries(places.filter((place) => side !== "both" || place.both).map((place) => [place.key, side])),
});

/** The choice made everywhere; null when they differ or one is open. */
export function sameEverywhere(places: readonly Place[], choices: Choices): ClashSide | null {
  const first = places[0] ? chosenAt(choices, places[0]) : null;
  return places.every((place) => chosenAt(choices, place) === first) ? first : null;
}

/** The answer for the vault, one for each place in order; null while one is open. */
export function answerOf(places: readonly Place[], choices: Choices): ClashSide[] | null {
  const sides = places.map((place) => chosenAt(choices, place));
  return sides.every((side) => side !== null) ? sides : null;
}

/** The choices that are for places of these: the others belong to a text that is no longer there. */
export const stillFit = (places: readonly Place[], choices: Choices): Choices =>
  Object.fromEntries(places.flatMap((place) => (choices[place.key] ? [[place.key, choices[place.key]!]] : [])));

/** A line both versions have, or a place where they differ. */
export type Line = { same: string } | { place: Place };

/** The text from top to bottom, without the properties. */
export function linesIn(view: ClashView, places: readonly Place[]): Line[] {
  const of = new Map(places.map((place) => [place.part, place]));
  return view.parts.flatMap((part): Line[] => {
    if (part.kind === "same") return splitLines(part.text).map((same) => ({ same }));
    return part.kind === "lines" ? [{ place: of.get(part)! }] : [];
  });
}

/** Lines that stay in sight around each place, to know where it is. */
const AROUND = 2;

export const foldSame = (lines: readonly Line[]): Piece<Line>[] => foldUnchanged(lines, (line) => "place" in line, AROUND);

/** "2 left to choose". */
export const leftWords = (left: number): string => `${left} left to choose`;
