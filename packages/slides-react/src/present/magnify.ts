// A part of the slide shown larger, in both windows at once: the slide is drawn at twice its size round a place on it, which stays where it
// is, and a drag moves the rest into view. Another slide puts it away.

import type { CSSProperties } from "react";

import type { LaserAt } from "./ink/model.ts";

/** How much larger. */
export const LARGER = 2;

/** Where it is shown larger when the pointer was not on the slide: most slides begin at the top left. */
export const FIRST_PLACE = { x: 0.25, y: 0.3 };

const share = (value: number): string => `${(value * 100).toFixed(2)}%`;

/** The look of a slide shown larger round a place on it. */
export function magnifiedStyle(at: LaserAt): CSSProperties {
  return { transformOrigin: `${share(at.x)} ${share(at.y)}`, transform: `scale(${LARGER})` };
}

/** The place it is shown round after a drag by `dx` and `dy`, as shares of the frame's width and height. */
export function dragged(at: LaserAt, dx: number, dy: number): LaserAt {
  const within = (value: number) => Math.min(Math.max(value, 0), 1);
  return { ...at, x: within(at.x - dx / (LARGER - 1)), y: within(at.y - dy / (LARGER - 1)) };
}
