// What a slide holds, as far as a layout cares: which of its slots are filled.

import type { Element, Slide } from "@kasten-slides/wasm";

const hasWords = (element: Element): boolean => {
  if (element.type === "text") return element.text.paragraphs.some((paragraph) => paragraph.runs.some((run) => run.field != null || run.t.trim() !== ""));
  if (element.type === "image") return element.src.trim() !== "";
  return true;
};

/** Whether an element is a slot of the layout that nobody filled. */
export const isEmptySlot = (element: Element): boolean => Boolean(element.placeholder) && !hasWords(element);

/** The roles of the slots that hold something. */
export const usedRoles = (slide: Slide): string[] => slide.elements.flatMap((element) => (element.placeholder && hasWords(element) ? [element.placeholder] : []));

/** Whether there is anything on the slide to arrange. */
export const hasContent = (slide: Slide): boolean => slide.elements.some((element) => !isEmptySlot(element));
