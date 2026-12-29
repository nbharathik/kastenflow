// A text box that resizes to fit its words follows them when their look or its width is changed from outside, with the box closed (an open
// one measures itself as it is typed in). Only a laid-out page can say how tall words are, so this comes a moment after the change and joins
// its step of undo.

import type { Element, Probe } from "@kasten-slides/wasm";

import { boxOf, placeholderOf } from "../../theme/index.ts";
import type { EditorSession } from "./session.ts";

type TextBox = Extract<Element, { type: "text" }>;

/** How tall the words of each text box are at its width, by id. Nothing for a page that has no layout. */
export async function wordHeights(session: EditorSession, boxes: readonly TextBox[]): Promise<(id: string) => number | undefined> {
  const { theme } = session.deck;
  const { layout } = session.slide;
  const { loadMeasurer, measureProbes } = await import("../lint/measure.ts");
  await loadMeasurer();
  const probes: Probe[] = boxes.flatMap((element) => {
    const box = boxOf(theme, layout, element);
    return box ? [{ id: element.id, areaWidth: box.w, areaHeight: box.h, parts: [{ base: placeholderOf(theme, layout, element)?.style ?? "body", text: element.text }] }] : [];
  });
  const heights = measureProbes(theme, probes);
  return (id) => heights[id]?.textHeight || undefined;
}

/** Makes those of the elements that resize to fit their words as tall as the words are now, in the step that was made last. */
export async function refit(session: EditorSession, ids: readonly string[]): Promise<void> {
  const boxes = session.elements.find(ids).filter((e): e is TextBox => e.type === "text" && e.text.fit === "resize");
  if (boxes.length === 0) return;
  const slide = session.state.slideId;
  const { deck } = session;
  const heightOf = await wordHeights(session, boxes);
  // Something else was done, or undone, meanwhile: its step is not this one's to join.
  if (session.deck !== deck) return;
  const patches = boxes.flatMap((element) => {
    const needed = heightOf(element.id);
    const have = session.elements.boxOf(element)?.h ?? 0;
    return needed && Math.abs(needed - have) > 0.5 ? [{ id: element.id, patch: { h: Math.ceil(needed) } }] : [];
  });
  if (patches.length > 0) session.run(() => session.core.applyIntoLast("patch_elements", { slide, patches }));
}
