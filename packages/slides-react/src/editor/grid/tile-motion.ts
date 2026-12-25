// The tiles of the grid move to their places instead of jumping there: they make room for slides in the hand, and glide when the order
// changes some other way (a key, an undo). Where every tile is comes from the layout, so nothing is measured.

import { type MutableRefObject, type RefObject, useLayoutEffect, useRef } from "react";

import type { Drop } from "../filmstrip/reorder.ts";
import { EASE, moveMs, motionOn, play } from "../motion.ts";
import { type GridGeometry, tileAt } from "./layout.ts";

/** The most tiles one change moves at once. */
const MOST_ANIMATED = 60;

const tilesOf = (root: HTMLElement) => root.querySelectorAll<HTMLElement>(".ks-gv-tile[data-slide]");

export function useTileMotion(
  grid: RefObject<HTMLElement | null>,
  order: readonly string[],
  geometry: GridGeometry,
  shifts: ReadonlyMap<string, { x: number; y: number }> | null,
  landing: MutableRefObject<Drop | null>,
  dragging: boolean,
): void {
  // Tiles making room: the stylesheet makes them glide.
  const moved = useRef<Set<HTMLElement>>(new Set());
  useLayoutEffect(() => {
    const root = grid.current;
    if (!root) return;
    const now = new Set<HTMLElement>();
    if (shifts && shifts.size > 0) {
      for (const tile of tilesOf(root)) {
        const by = shifts.get(tile.dataset.slide ?? "");
        if (!by) continue;
        tile.style.transform = `translate(${by.x}px, ${by.y}px)`;
        now.add(tile);
      }
    }
    for (const tile of moved.current) if (!now.has(tile)) tile.style.transform = "";
    moved.current = now;
  }, [grid, shifts]);

  const before = useRef<{ order: readonly string[]; geometry: GridGeometry } | null>(null);
  useLayoutEffect(() => {
    const was = before.current;
    before.current = { order, geometry };
    const root = grid.current;
    if (dragging || !root) return;
    const drop = landing.current;
    landing.current = null;
    if (drop?.moved) {
      // The tiles are already where they will be: their shifts go without a glide.
      root.dataset.still = "";
      requestAnimationFrame(() => requestAnimationFrame(() => delete root.dataset.still));
    }
    const duration = moveMs(root);
    if (!motionOn() || duration <= 0) return;
    if (drop) {
      for (const id of drop.ids) {
        const tile = root.querySelector<HTMLElement>(`.ks-gv-tile[data-slide="${id}"]`);
        const box = tile?.querySelector<HTMLElement>(".ks-gv-frame")?.getBoundingClientRect();
        if (!tile || !box) continue;
        const [dx, dy] = [drop.from.x - box.left, drop.from.y - box.top];
        if (Math.hypot(dx, dy) >= 2) play(tile, [{ transform: `translate(${dx}px, ${dy}px)` }, { transform: "none" }], { duration, easing: EASE });
      }
      return;
    }
    // A window made wider or narrower lays the tiles out anew; that is not a move.
    if (!was || was.order === order || was.geometry !== geometry) return;
    const places = new Map(was.order.map((id, i) => [id, i]));
    const scroller = root.parentElement;
    const [top, height] = [scroller?.scrollTop ?? 0, scroller?.clientHeight || Number.POSITIVE_INFINITY];
    let count = 0;
    const tiles = [...tilesOf(root)];
    for (const [i, id] of order.entries()) {
      const from = places.get(id);
      if (from === undefined || from === i || count >= MOST_ANIMATED) continue;
      const [a, b] = [tileAt(from, was.geometry), tileAt(i, geometry)];
      if (b.top + geometry.tileHeight < top || b.top > top + height) continue;
      const tile = tiles[i];
      if (tile && play(tile, [{ transform: `translate(${a.left - b.left}px, ${a.top - b.top}px)` }, { transform: "none" }], { duration, easing: EASE })) count += 1;
    }
  }, [grid, order, geometry, landing, dragging]);
}
