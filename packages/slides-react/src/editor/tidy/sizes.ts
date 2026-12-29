// Making nearly equal sizes equal. Boxes someone drew to match by eye differ by a few units; those become one size, the middle one of
// them, and a box that is plainly another size keeps it. A box with words is never made too small for them.

import type { Box } from "../../theme/index.ts";

/** One thing to put in place. */
export interface Piece {
  id: string;
  /** The upright box round it, in slide units. */
  box: Box;
  /** `free` takes any width and height, `ratio` keeps its proportions (a picture), `fixed` keeps its size (a group, a turned box). */
  size: "free" | "ratio" | "fixed";
  /** Sides that are not this tool's to set, such as the height of a box that grows with its words. */
  keep?: Partial<Record<Side, boolean>>;
  /** Whether what is in it still fits at this size; it always does when absent. */
  fits?(w: number, h: number): boolean;
}

export type Side = "w" | "h";
export type Size = Pick<Box, "w" | "h">;

/** How much two sizes may differ and still be meant to be the same. */
export const NEAR = 0.12;
/** Differences below this many units are nothing. */
const DUST = 0.01;

/** The middle value; the mean of the two middle ones when there is an even number. */
export function median(values: readonly number[]): number {
  const list = [...values].sort((a, b) => a - b);
  const half = list.length >> 1;
  return list.length % 2 === 1 ? list[half]! : ((list[half - 1] ?? 0) + (list[half] ?? 0)) / 2;
}

/** The members in lots whose values are all within `NEAR` of the middle of the lot. */
function lots(members: readonly number[], value: (i: number) => number): number[][] {
  if (members.length < 2) return [];
  const middle = median(members.map(value));
  const near = members.filter((i) => Math.abs(value(i) - middle) <= middle * NEAR);
  if (near.length === 0) return [];
  const rest = members.filter((i) => !near.includes(i));
  return [near, ...lots(rest.filter((i) => value(i) < middle), value), ...lots(rest.filter((i) => value(i) > middle), value)];
}

/** The size a piece has when its `side` is `to`. */
function resized(piece: Piece, size: Size, side: Side, to: number): Size {
  if (piece.size !== "ratio") return { ...size, [side]: to };
  const scale = to / size[side];
  return { w: size.w * scale, h: size.h * scale, [side]: to };
}

/** Makes one side of the pieces of a line equal where they nearly are, in `sizes`. */
function level(pieces: readonly Piece[], line: readonly number[], side: Side, ratios: boolean, sizes: Size[]): void {
  const members = line.filter((i) => {
    const piece = pieces[i]!;
    return sizes[i]![side] > 0 && !piece.keep?.[side] && (piece.size === "free" || (ratios && piece.size === "ratio"));
  });
  for (const lot of lots(members, (i) => sizes[i]![side])) {
    const values = lot.map((i) => sizes[i]![side]).sort((a, b) => a - b);
    if (lot.length < 2 || values.at(-1)! - values[0]! <= DUST) continue;
    const middle = median(values);
    // The largest of them always does: nobody has to shrink.
    const to = [Math.round(middle), ...values.filter((value) => value >= middle)].find((candidate) =>
      lot.every((i) => {
        const [piece, size] = [pieces[i]!, sizes[i]!];
        const next = resized(piece, size, side, candidate);
        return candidate > 0 && (candidate >= size[side] - DUST || !piece.fits || piece.fits(next.w, next.h));
      }),
    );
    if (to !== undefined) for (const i of lot) sizes[i] = resized(pieces[i]!, sizes[i]!, side, to);
  }
}

/** The sizes of the pieces once those of each row and of each column that are nearly equal are equal. `whole` compares over all the lines too, as a grid does. */
export function evenSizes(pieces: readonly Piece[], rows: readonly number[][], columns: readonly number[][], whole: boolean, ratioSide: Side): Size[] {
  const sizes = pieces.map(({ box }): Size => ({ w: box.w, h: box.h }));
  const all = pieces.map((_, i) => i);
  // A picture follows one side only: it cannot take both a height and a width from its neighbours.
  const order: Side[] = ratioSide === "h" ? ["h", "w"] : ["w", "h"];
  for (const side of order) {
    for (const line of side === "h" ? rows : columns) level(pieces, line, side, side === ratioSide, sizes);
    if (whole) level(pieces, all, side, side === ratioSide, sizes);
  }
  return sizes;
}
