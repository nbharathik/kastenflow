// Where something that is being made will stand, worked out as "Insert" works it out, so that the preview shows it in its own shape.

import type { Element } from "@kasten-slides/wasm";

import { boxed, shownSlide } from "../insert-composite.ts";
import { type PlaceHow, placeNew } from "../placement.ts";
import type { EditorSession } from "../session/session.ts";
import type { Box } from "../session/types.ts";

export function standing(session: EditorSession, element: Element, size: { w: number; h: number }, how: PlaceHow): { element: Element; box: Box } {
  const { box } = placeNew(shownSlide(session), size, how);
  return { element: boxed(element, box), box };
}
