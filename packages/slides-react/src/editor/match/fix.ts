// Writes the theme's values where a person ticked them: one batch, so one step of undo, however many slides it touches. Only the values
// found are written; words, and every setting that was not ticked, are handed back as they were.

import type { Deck, Element, JsonValue } from "@kasten-slides/wasm";

import { findElement } from "../session/scope.ts";
import type { EditorSession } from "../session/session.ts";
import type { Place } from "./rows.ts";
import type { Spot } from "./scan.ts";
import type { Path } from "./walk.ts";

type Operations = Parameters<EditorSession["core"]["applyBatch"]>[0];
type Holder = Record<string | number, unknown>;

function write(root: Holder, path: Path, to: Spot["to"]): void {
  let at = root;
  for (const key of path.slice(0, -1)) at = at[key] as Holder;
  const last = path.at(-1)!;
  if (to === null) delete at[last];
  else at[last] = to;
}

/** The merge patch that makes these changes: whole lists, since a patch cannot reach into one. */
function patchOf(element: Element, spots: readonly Spot[]): JsonValue {
  const held = element as unknown as Holder;
  const patch: Holder = {};
  for (const { path, to } of spots) {
    const [key, ...rest] = path as [string, ...(string | number)[]];
    if (rest.length === 0) patch[key] = to;
    else write((patch[key] ??= structuredClone(held[key])) as Holder, rest, to);
  }
  return patch as JsonValue;
}

/** The operations that fix these places in `deck`. */
export function fixesFor(deck: Deck, places: readonly Place[]): Operations {
  const slides = new Map<string, Map<string | null, Spot[]>>();
  for (const { slide, find } of places) {
    const elements = slides.get(slide) ?? new Map<string | null, Spot[]>();
    slides.set(slide, elements.set(find.element, [...(elements.get(find.element) ?? []), ...find.spots]));
  }
  const operations: Operations = [];
  for (const slide of deck.slides) {
    const elements = slides.get(slide.id);
    if (!elements) continue;
    const patches = [...elements].flatMap(([id, spots]) => {
      const element = id === null ? undefined : findElement(slide.elements, id);
      return element ? [{ id: element.id, patch: patchOf(element, spots) }] : [];
    });
    if (patches.length > 0) operations.push(["patch_elements", { slide: slide.id, patches }]);
    const color = elements.get(null)?.[0]?.to;
    if (typeof color === "string") operations.push(["set_background", { slide: slide.id, background: { ...slide.background, color } }]);
  }
  return operations;
}

/** Fixes these places as one step of undo. Answers whether it was done. */
export function fixPlaces(session: EditorSession, places: readonly Place[]): boolean {
  const operations = fixesFor(session.deck, places);
  return operations.length > 0 && session.run(() => session.core.applyBatch(operations)) !== undefined;
}
