// Rectangles, and where a label goes. Pure.

import { overlaps, type Box } from "../browser/bounds";

export type { Box };

/** The part of `a` that is in `b`, or null when there is none. */
export function shared(a: Box, b: Box): Box | null {
  const box = { left: Math.max(a.left, b.left), top: Math.max(a.top, b.top), right: Math.min(a.right, b.right), bottom: Math.min(a.bottom, b.bottom) };
  return box.right > box.left && box.bottom > box.top ? box : null;
}

export const areaOf = (box: Box): number => Math.max(0, box.right - box.left) * Math.max(0, box.bottom - box.top);

const over = (a: Box, b: Box): number => {
  const both = shared(a, b);
  return both ? areaOf(both) : 0;
};
const sum = (box: Box, others: readonly Box[]): number => others.reduce((all, other) => all + over(box, other), 0);

/** Taller than this, a label goes beside the top and not the middle. */
const TALL = 56;

export interface Spot {
  /** The thing, as much of it as can be seen. */
  box: Box;
  /** Its own words (or its picture, when it has none): what a label must leave to be read. */
  words: readonly Box[];
  /** Words next to it that belong to nothing that is pressed. */
  beside?: readonly Box[];
}

export interface Size {
  width: number;
  height: number;
}

/** The places a label can have at `box`, the best first: at its start, before it, at its end, after it, and at a corner. */
function placesAt(box: Box, { width, height }: Size): { left: number; top: number }[] {
  const tall = box.bottom - box.top > TALL;
  const top = tall ? box.top + 4 : (box.top + box.bottom - height) / 2;
  const { left, right } = box;
  const above = box.top - height;
  return [
    { left: left + 1, top },
    { left: left - width - 1, top },
    { left: right - width - 1, top },
    { left: right + 1, top },
    { left: left - width / 2, top: above + 4 },
    { left: right - width / 2, top: above + 4 },
    { left, top: above },
    { left, top: box.bottom },
    { left: right - width, top: above },
    { left: right - width, top: box.bottom },
  ];
}

/** Where each label goes: inside `room`, off the words of its own thing, and as little as can be over anything else. */
export function placeLabels(spots: readonly Spot[], sizes: readonly Size[], room: Box): { left: number; top: number }[] {
  const placed: Box[] = [];
  return spots.map((spot, i) => {
    const size = sizes[i]!;
    const reach = { left: spot.box.left - size.width * 2, top: spot.box.top - size.height * 2, right: spot.box.right + size.width * 2, bottom: spot.box.bottom + size.height * 2 };
    const near = spots.filter((other) => other !== spot && overlaps(other.box, reach));
    const theirs = [...near.flatMap((other) => other.words), ...(spot.beside ?? [])].filter((words) => overlaps(words, reach));
    const labels = placed.filter((label) => overlaps(label, reach));
    let best = { left: 0, top: 0 };
    let least = Infinity;
    placesAt(spot.box, size).forEach((place, order) => {
      const left = Math.min(Math.max(place.left, room.left), room.right - size.width);
      const top = Math.min(Math.max(place.top, room.top), room.bottom - size.height);
      const box = { left, top, right: left + size.width, bottom: top + size.height };
      const cost = sum(box, spot.words) * 1000 + sum(box, labels) * 400 + sum(box, theirs) * 40 + sum(box, near.map((other) => other.box)) / 2 + order;
      if (cost < least) {
        least = cost;
        best = { left, top };
      }
    });
    placed.push({ ...best, right: best.left + size.width, bottom: best.top + size.height });
    return best;
  });
}
