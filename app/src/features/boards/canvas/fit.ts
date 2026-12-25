// How "fit everything in view" frames a board: air all round, and room at the
// left for the strip of tools, which would lie over the first things.

import { getViewportForBounds, type Viewport } from "@xyflow/react";

import type { FlowNode } from "./model/flow";
import { bounds } from "./model/geometry";

export const FIT = { padding: { top: 0.12, right: 0.12, bottom: 0.12, left: "96px" }, maxZoom: 1 } as const;

/** A board shown inside a page has no strip. */
export const FIT_EMBEDDED = { padding: 0.12, maxZoom: 1 } as const;

/** The view that shows all of `nodes` in `room`; undefined while that has no size (a tab not on show). */
export function fitted(nodes: readonly FlowNode[], room: HTMLElement, embedded: boolean): Viewport | undefined {
  const { offsetWidth: width, offsetHeight: height } = room;
  const all = bounds(nodes.filter((n) => !n.hidden).map((n) => ({ ...n.position, width: n.width ?? 0, height: n.height ?? 0 })));
  if (!all || !width || !height) return undefined;
  const { padding, maxZoom } = embedded ? FIT_EMBEDDED : FIT;
  return getViewportForBounds(all, width, height, 0.05, maxZoom, padding);
}
