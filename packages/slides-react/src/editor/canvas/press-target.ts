// What a press on the slide is on: one of the handles drawn over it, or the slide itself.

import type { SyntheticEvent } from "react";

import type { Target } from "./controller.ts";

/**
 * Whether an event is on the element that hears of it. A card or a menu opened from something on the slide (the link card of an open box)
 * is drawn at the end of the page, but React tells the slide of what happens in it all the same: that is the card's, not the slide's.
 */
export const isOnIt = (event: SyntheticEvent<Element>): boolean => event.target instanceof Node && event.currentTarget.contains(event.target);

export const targetOf = (element: EventTarget | null): Target => {
  if (!(element instanceof Element)) return { kind: "surface" };
  const handle = element.closest<HTMLElement>("[data-handle]")?.dataset.handle;
  if (handle) return { kind: "handle", handle: handle as never };
  if (element.closest("[data-rotate]")) return { kind: "rotate" };
  const end = element.closest<HTMLElement>("[data-end]")?.dataset.end;
  if (end === "start" || end === "end") return { kind: "end", end };
  // The move handle: of the block whose id it carries, or of the selection when it carries none.
  const move = element.closest<HTMLElement>("[data-move]");
  if (move) return { kind: "move", id: move.dataset.move || null };
  return { kind: "surface" };
};
