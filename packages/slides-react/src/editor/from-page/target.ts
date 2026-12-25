// Where blocks of a page go on a slide: the empty slot under the pointer, else the one that is picked, else the first that suits them, else
// the free place in line with the title. The same answer marks the place while they are dragged and puts them there when they are let go.

import type { Element, ListKind } from "@kasten-slides/wasm";

import { boxOf, placeholderOf } from "../../theme/index.ts";
import { type PlaceOn, freePlace, isEmptyPrompt, slotToFill } from "../placement.ts";
import type { Box } from "../session/types.ts";
import { type Part, partsOf } from "./parts.ts";

export interface Target {
  box: Box;
  /** The empty slot they fill. */
  slot?: Element;
  /** The look of the slot's words. */
  style?: string | null;
  list?: ListKind | null;
}

/** What some blocks need: a slot that takes words, one for a picture, one for code, or a title. */
type Need = "text" | "picture" | "code" | "block";

const MEDIA = new Set(["image", "table", "code", "math"]);

function needOf(parts: readonly Part[]): Need {
  const [first] = parts;
  if (parts.length !== 1 || !first || !MEDIA.has(first.type)) return "text";
  return first.type === "image" ? "picture" : first.type === "code" ? "code" : "block";
}

/** The least free place that is worth taking: for words, and for what is not words. */
const LEAST = { words: { w: 200, h: 56 }, media: { w: 160, h: 96 } };

function slotOf(on: PlaceOn, slot: Element): Target | null {
  const box = boxOf(on.theme, on.layout, slot);
  const def = placeholderOf(on.theme, on.layout, slot);
  return box ? { box, slot, style: def?.style ?? "body", list: def?.list ?? null } : null;
}

const takesWords = (on: PlaceOn, slot: Element): boolean => slot.type === "text" && placeholderOf(on.theme, on.layout, slot)?.style !== "code";

/** Whether this very slot takes the blocks. A title takes one line of words, and only when it is pointed at or picked. */
function takes(on: PlaceOn, id: string, parts: readonly Part[]): Element | undefined {
  const element = on.elements.find((one) => one.id === id);
  if (!element || element.locked || !isEmptyPrompt(element)) return undefined;
  const need = needOf(parts);
  if (element.placeholder === "title" || element.placeholder === "subtitle") return parts.length === 1 && (parts[0]?.type === "heading" || parts[0]?.type === "paragraph") ? element : undefined;
  const slot = slotToFill({ ...on, selection: [id] }, "none");
  if (slot?.id !== id) return undefined;
  if (need === "text") return takesWords(on, slot) ? slot : undefined;
  if (slot.type === "image") return need === "picture" ? slot : undefined;
  return slot;
}

/** Where the blocks go; null when the slide has no room for them. `under` is the element the pointer is over. */
export function targetOf(on: PlaceOn, markdown: string, under?: string | null): Target | null {
  const parts = partsOf(markdown);
  const need = needOf(parts);
  for (const id of [under, on.selection?.length === 1 ? on.selection[0] : undefined]) {
    const slot = id ? takes(on, id, parts) : undefined;
    const target = slot ? slotOf(on, slot) : null;
    if (target) return target;
  }
  const first = on.elements.find((element) => takes(on, element.id, parts) && element.placeholder !== "title" && element.placeholder !== "subtitle" && (need !== "code" || !takesWords(on, element)));
  const slot = first ?? (need === "code" ? on.elements.find((element) => element.placeholder !== "title" && element.placeholder !== "subtitle" && takes(on, element.id, parts)) : undefined);
  const target = slot ? slotOf(on, slot) : null;
  if (target) return target;
  const box = freePlace({ ...on, selection: [] }, need === "text" ? LEAST.words : LEAST.media);
  return box ? { box } : null;
}
