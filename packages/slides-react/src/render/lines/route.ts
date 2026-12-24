// The path a line or a connector takes inside its box. A line runs from the
// box's top left corner to its bottom right one; the element's flips turn that
// into the other diagonal, so the path is always drawn in the box's own
// unflipped coordinates.

import type { Route, Side } from "@kasten-slides/wasm";

import { num } from "../format.ts";

export type Pt = readonly [number, number];

/** A stretch of the path: a straight line to `to`, or a cubic curve with two control points. */
export interface Seg {
  readonly to: Pt;
  readonly control?: readonly [Pt, Pt];
}

export interface RoutePath {
  readonly start: Pt;
  readonly segs: readonly Seg[];
}

/** A polyline through the points, leaving out any step that goes nowhere. */
function through(start: Pt, ...rest: Pt[]): RoutePath {
  const segs: Seg[] = [];
  let at = start;
  for (const to of rest) {
    if (at[0] !== to[0] || at[1] !== to[1]) segs.push({ to });
    at = to;
  }
  return { start, segs };
}

/** The sides of the two boxes a connector joins; a line that joins none has no ends. */
export interface Ends {
  readonly from?: Side | null | undefined;
  readonly to?: Side | null | undefined;
}

const upright = (side: Side | null | undefined): boolean => side === "top" || side === "bottom";

/**
 * The path of a line in a box of `w` x `h`. Straight goes corner to corner. Elbow and curved leave a box and come
 * in square to the side they are on: between two left and right sides across to the middle, down and across again
 * (PowerPoint's bentConnector3), between a top and a bottom the same turned a quarter, and from one kind to the
 * other round one corner (its bentConnector2). A line that joins nothing goes across first.
 */
export function routePath(route: Route | null | undefined, w: number, h: number, ends?: Ends): RoutePath {
  if (route !== "elbow" && route !== "curved") return through([0, 0], [w, h]);
  const [down, arrivesDown] = [upright(ends?.from), upright(ends?.to)];
  const bends: [Pt, Pt] =
    down === arrivesDown
      ? down
        ? [
            [0, h / 2],
            [w, h / 2],
          ]
        : [
            [w / 2, 0],
            [w / 2, h],
          ]
      : down
        ? [
            [0, h / 2],
            [w / 2, h],
          ]
        : [
            [w / 2, 0],
            [w, h / 2],
          ];
  if (route === "curved") return { start: [0, 0], segs: [{ to: [w, h], control: bends }] };
  if (down === arrivesDown) return through([0, 0], ...bends, [w, h]);
  return through([0, 0], down ? [0, h] : [w, 0], [w, h]);
}

/** Where the label of a connector sits: the middle of its line. */
export function middleOf(path: RoutePath): Pt {
  const curve = path.segs.find((seg) => seg.control);
  if (curve?.control) {
    const [c1, c2] = curve.control;
    const mix = (k: 0 | 1): number => (path.start[k] + 3 * c1[k] + 3 * c2[k] + curve.to[k]) / 8;
    return [mix(0), mix(1)];
  }
  const points: Pt[] = [path.start, ...path.segs.map((seg) => seg.to)];
  const lengths = path.segs.map((seg, i) => distance(points[i] ?? path.start, seg.to));
  let left = lengths.reduce((total, length) => total + length, 0) / 2;
  for (const [i, length] of lengths.entries()) {
    const [from, to] = [points[i], points[i + 1]];
    if (from && to && length > 0 && left <= length) return [from[0] + ((to[0] - from[0]) * left) / length, from[1] + ((to[1] - from[1]) * left) / length];
    left -= length;
  }
  return path.start;
}

/** The path as the `d` of an SVG path. */
export function pathData(path: RoutePath): string {
  const point = ([x, y]: Pt) => `${num(x)} ${num(y)}`;
  const segment = (seg: Seg) => (seg.control ? `C${point(seg.control[0])} ${point(seg.control[1])} ${point(seg.to)}` : `L${point(seg.to)}`);
  return `M${point(path.start)}${path.segs.map(segment).join("")}`;
}

const distance = (a: Pt, b: Pt): number => Math.hypot(b[0] - a[0], b[1] - a[1]);

/** The unit vector from `a` to `b`, or null when they are the same point. */
function heading(a: Pt, b: Pt): Pt | null {
  const len = distance(a, b);
  return len < 1e-9 ? null : [(b[0] - a[0]) / len, (b[1] - a[1]) / len];
}

/** Each segment as the points it is drawn through: where it starts, its control points, where it ends. */
function outlines(path: RoutePath): Pt[][] {
  let at = path.start;
  return path.segs.map((seg) => {
    const points: Pt[] = [at, ...(seg.control ?? []), seg.to];
    at = seg.to;
    return points;
  });
}

/** The direction the path travels at its end; along the chord if the last stretch has no length, and to the right if the path has none. */
export function endDirection(path: RoutePath): Pt {
  for (const points of outlines(path).reverse()) {
    const tip = points[points.length - 1];
    if (!tip) continue;
    for (const before of points.slice(0, -1).reverse()) {
      const dir = heading(before, tip);
      if (dir) return dir;
    }
  }
  const last = path.segs[path.segs.length - 1];
  return (last && heading(path.start, last.to)) ?? [1, 0];
}

/** The direction the path travels at its start. */
export function startDirection(path: RoutePath): Pt {
  for (const points of outlines(path)) {
    const [origin, ...after] = points;
    if (!origin) continue;
    for (const next of after) {
      const dir = heading(origin, next);
      if (dir) return dir;
    }
  }
  return endDirection(path);
}

const advance = (p: Pt, dir: Pt, by: number): Pt => [p[0] + dir[0] * by, p[1] + dir[1] * by];

/** The path with `by` cut off its end, so a line does not poke out through the arrowhead that sits there. */
export function trimEnd(path: RoutePath, by: number): RoutePath {
  const last = path.segs[path.segs.length - 1];
  if (!last || by <= 0) return path;
  const before = path.segs[path.segs.length - 2]?.to ?? path.start;
  const dir = endDirection({ start: before, segs: [last] });
  const cut = -Math.min(by, distance(before, last.to));
  const shortened: Seg = last.control
    ? { to: advance(last.to, dir, cut), control: [last.control[0], advance(last.control[1], dir, cut)] }
    : { to: advance(last.to, dir, cut) };
  return { start: path.start, segs: [...path.segs.slice(0, -1), shortened] };
}

/** The path with `by` cut off its start. */
export function trimStart(path: RoutePath, by: number): RoutePath {
  const first = path.segs[0];
  if (!first || by <= 0) return path;
  const dir = startDirection({ start: path.start, segs: [first] });
  const cut = Math.min(by, distance(path.start, first.to));
  const moved: Seg = first.control ? { to: first.to, control: [advance(first.control[0], dir, cut), first.control[1]] } : { to: first.to };
  return { start: advance(path.start, dir, cut), segs: [moved, ...path.segs.slice(1)] };
}
