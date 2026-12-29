// Where the keys go on a board: the order Tab reads it in, the nearest thing
// in the direction of an arrow, and where the next sticky of a row goes.

import type { BoardNode } from "../../../../lib/vault/types";
import { FOLDED_HEIGHT, STICKY, bottom, centre, overlaps, right, shownRect, type Rect } from "./geometry";
import type { Point } from "./placement";
import { contents as held } from "./sections";

export type Direction = "left" | "right" | "up" | "down";

/** A section is its label for the keys: its frame lies around the things in it, and would be the nearest to all of them. */
const LABEL_WIDTH = 240;

/** The part of a node that the keys go by. */
export function keyRect(node: BoardNode): Rect {
  const r = shownRect(node);
  return node.kind === "group" ? { ...r, width: Math.min(r.width, LABEL_WIDTH), height: Math.min(r.height, FOLDED_HEIGHT) } : r;
}

/** Top to bottom in rows, each from left to right. What starts above the middle of a row's first thing is in that row. */
export function inRows(nodes: readonly BoardNode[]): BoardNode[] {
  const down = nodes.map((node) => ({ node, r: keyRect(node) })).sort((a, b) => a.r.y - b.r.y || a.r.x - b.r.x);
  const rows: (typeof down)[] = [];
  let until = -Infinity;
  for (const one of down) {
    if (one.r.y < until) rows[rows.length - 1]!.push(one);
    else {
      rows.push([one]);
      until = one.r.y + one.r.height / 2;
    }
  }
  return rows.flatMap((row) => row.sort((a, b) => a.r.x - b.r.x).map((one) => one.node));
}

const orders = new WeakMap<readonly BoardNode[], BoardNode[]>();

/** The board as it is read: a section, then what is in it, and so on. Remembered for as long as the list is the same one. */
export function readingOrder(nodes: readonly BoardNode[]): BoardNode[] {
  const known = orders.get(nodes);
  if (known) return known;
  // The smallest section around a thing is the one it is read in.
  const inside = new Map<string | null, BoardNode[]>();
  const home = homes(nodes);
  for (const node of nodes) {
    const at = home.get(node.id) ?? null;
    inside.set(at, [...(inside.get(at) ?? []), node]);
  }
  const out: BoardNode[] = [];
  const read = (at: string | null) => {
    for (const node of inRows(inside.get(at) ?? [])) {
      out.push(node);
      if (node.kind === "group") read(node.id);
    }
  };
  read(null);
  orders.set(nodes, out);
  return out;
}

const around = new WeakMap<readonly BoardNode[], ReadonlyMap<string, string>>();

/** The smallest section around each thing that is in one, by id. */
export function homes(nodes: readonly BoardNode[]): ReadonlyMap<string, string> {
  const known = around.get(nodes);
  if (known) return known;
  const home = new Map<string, string>();
  const large = nodes.filter((n) => n.kind === "group").sort((a, b) => b.width * b.height - a.width * a.height);
  for (const section of large) for (const node of held(nodes, section)) home.set(node.id, section.id);
  around.set(nodes, home);
  return home;
}

/** How far apart two stretches are; 0 when they overlap. */
const gap = (a0: number, a1: number, b0: number, b1: number) => Math.max(0, b0 - a1, a0 - b1);

/** The nearest of `nodes` from `from` in a direction. What lies straight ahead wins over what is nearer but to the side. */
export function nearest(nodes: readonly BoardNode[], from: Rect, dir: Direction, skip: ReadonlySet<string> = new Set()): BoardNode | null {
  const across = dir === "left" || dir === "right";
  const sign = dir === "right" || dir === "down" ? 1 : -1;
  const start = centre(from);
  let best: { node: BoardNode; score: number } | null = null;
  for (const node of nodes) {
    if (skip.has(node.id)) continue;
    const r = keyRect(node);
    const to = centre(r);
    const ahead = sign * (across ? to.x - start.x : to.y - start.y);
    const aside = Math.abs(across ? to.y - start.y : to.x - start.x);
    if (ahead <= 0) continue;
    const beside = across ? gap(from.y, bottom(from), r.y, bottom(r)) : gap(from.x, right(from), r.x, right(r));
    // More to the side than ahead: that is what the other two arrows are for.
    if (beside > 0 && aside > ahead * 2) continue;
    const away = across ? gap(from.x, right(from), r.x, right(r)) : gap(from.y, bottom(from), r.y, bottom(r));
    const score = away + ahead * 0.1 + beside * 2.5 + aside * 0.3;
    if (!best || score < best.score) best = { node, score };
  }
  return best?.node ?? null;
}

/** The thing nearest to a point, to begin with. */
export function nearestTo(nodes: readonly BoardNode[], at: Point): BoardNode | null {
  let best: { node: BoardNode; far: number } | null = null;
  for (const node of nodes) {
    const r = keyRect(node);
    const far = Math.hypot(gap(r.x, right(r), at.x, at.x), gap(r.y, bottom(r), at.y, at.y));
    if (!best || far < best.far) best = { node, far };
  }
  return best?.node ?? null;
}

/** Between stickies written one after the other, and how many go in a row. */
const BETWEEN = 24;
const IN_A_ROW = 5;

/** Where the sticky after `last` goes: to its right, and in a new row below after five. Never onto something that is there. */
export function nextSpot(nodes: readonly BoardNode[], last: BoardNode): Point {
  const things = nodes.filter((n) => n.kind !== "group").map(shownRect);
  const here = shownRect(last);
  const row = [here];
  for (;;) {
    const before = things.find((r) => r.y === here.y && right(r) + BETWEEN === row[0]!.x);
    if (!before) break;
    row.unshift(before);
  }
  const fresh = { ...STICKY };
  const under = { x: row[0]!.x, y: Math.max(...row.map(bottom)) + BETWEEN };
  let spot = row.length >= IN_A_ROW ? under : { x: right(here) + BETWEEN, y: here.y };
  const hit = (at: Point) => things.find((r) => overlaps({ ...at, ...fresh }, r));
  if (hit(spot)) spot = under;
  for (let i = 0; i < things.length; i++) {
    const there = hit(spot);
    if (!there) break;
    spot = { x: spot.x, y: bottom(there) + BETWEEN };
  }
  return spot;
}
