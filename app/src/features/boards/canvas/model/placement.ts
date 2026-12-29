// Where new things go on a board: notes dropped at a point land there, and
// what is made from a menu, a key or the strip of tools goes near the middle
// of the view, where it covers nothing.

import type { BoardNode } from "../../../../lib/vault/types";
import { CARD, GAP, bottom, bounds, rectOf, right, shownRect, type Rect } from "./geometry";

export interface Point {
  x: number;
  y: number;
}

/** Top-left corners for `count` cards dropped at `at`: the first centred on
 * the point, the rest beside and below it in rows of up to four. */
export function dropGrid(at: Point, count: number, size: { width: number; height: number } = CARD): Point[] {
  const columns = Math.min(4, Math.max(1, Math.ceil(Math.sqrt(count))));
  const origin = { x: Math.round(at.x - size.width / 2), y: Math.round(at.y - size.height / 2) };
  return Array.from({ length: count }, (_, i) => ({
    x: origin.x + (i % columns) * (size.width + GAP),
    y: origin.y + Math.floor(i / columns) * (size.height + GAP),
  }));
}

/** What a new thing may not cover: everything but open sections, which are
 * ground. A folded one counts whole, as what lands in it would be hidden. */
export function obstacles(nodes: readonly BoardNode[]): Rect[] {
  return nodes.filter((n) => n.kind !== "group" || n.collapsed).map((n) => (n.kind === "group" ? rectOf(n) : shownRect(n)));
}

/** Room kept around a new thing. */
const AIR = 12;
/** How far the search goes out, in steps of GAP. */
const RINGS = 60;

/** Whether a box of `size` covers none of `there`, asked for corners a number of GAPs from `start`. Each thing marks the
 * corners it is in the way of once, so that a crowded board is not gone through for each of thousands of places. */
function freeIn(there: readonly Rect[], size: { width: number; height: number }, start: Point): (dx: number, dy: number) => boolean {
  const taken = new Set<number>();
  const span = 2 * RINGS + 1;
  const steps = (low: number, high: number) => [Math.max(-RINGS, Math.floor(low / GAP) + 1), Math.min(RINGS, Math.ceil(high / GAP) - 1)] as const;
  for (const r of there) {
    const [left, last] = steps(r.x - size.width - start.x, right(r) - start.x);
    const [top, low] = steps(r.y - size.height - start.y, bottom(r) - start.y);
    for (let x = left; x <= last; x++) for (let y = top; y <= low; y++) taken.add((x + RINGS) * span + y + RINGS);
  }
  return (dx, dy) => !taken.has((dx + RINGS) * span + dy + RINGS);
}

/** The corner nearest to `box` where it covers none of `there`: the box's own
 * place when that is free, else out from it on a grid, in `view` when there is
 * room in it. A board full all around gets it under everything. */
export function freeSpot(there: readonly Rect[], box: Rect, view?: Rect | null): Point {
  const start = { x: Math.round(box.x), y: Math.round(box.y) };
  const free = freeIn(there, { width: box.width + 2 * AIR, height: box.height + 2 * AIR }, { x: start.x - AIR, y: start.y - AIR });
  if (free(0, 0)) return start;
  const inView = (at: Point) => Boolean(view) && at.x >= view!.x && at.y >= view!.y && at.x + box.width <= right(view!) && at.y + box.height <= bottom(view!);
  const reach = view ? Math.max(view.width, view.height) : 0;
  let seen: { at: Point; far: number } | null = null;
  let any: { at: Point; far: number } | null = null;
  for (let ring = 1; ring <= RINGS; ring++) {
    const edge = ring * GAP;
    // Nothing further out is nearer than what was found.
    if (seen && seen.far <= edge) break;
    if (!seen && any && any.far <= edge && edge > reach) break;
    for (let i = -ring; i <= ring; i++) {
      for (const [dx, dy] of [[ring, i], [i, ring], [-ring, i], [i, -ring]] as const) {
        const at = { x: start.x + dx * GAP, y: start.y + dy * GAP };
        const far = Math.hypot(dx, dy) * GAP;
        const shown = inView(at);
        if (far >= ((shown ? seen : any)?.far ?? Infinity) || !free(dx, dy)) continue;
        if (shown) seen = { at, far };
        if (!any || far < any.far) any = { at, far };
      }
    }
  }
  const all = bounds(there);
  return seen?.at ?? any?.at ?? { x: start.x, y: Math.round(all ? bottom(all) : start.y) + GAP };
}

/** The corner that centres something of `size` on `at`. */
export const centredAt = (at: Point, size: { width: number; height: number }): Point => ({
  x: Math.round(at.x - size.width / 2),
  y: Math.round(at.y - size.height / 2),
});
