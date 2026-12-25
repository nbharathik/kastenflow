// Which pictures of a slide are living animations. Every window that draws a slide asks this, so it stays small; how one behaves is in use.ts.

import type { Element, Slide } from "@kasten-slides/wasm";

export type Picture = Extract<Element, { type: "image" }>;

export const isAnimationPath = (path: string): boolean => (path.toLowerCase().split(/[?#]/)[0] as string).endsWith(".animation.svg");

export const isAnimation = (element: Element | undefined): element is Picture => element?.type === "image" && isAnimationPath(element.src);

/** The animations among these elements, in groups too, with the group that holds each hidden or not left aside. */
export function animationsIn(elements: readonly Element[] | undefined): Picture[] {
  // A slide that is broken has no elements to look through; what draws it says so.
  return (elements ?? []).flatMap((element) => (element.type === "group" ? animationsIn(element.children) : isAnimation(element) ? [element] : []));
}

/** The files of a deck's animations, each once. */
export const animationFiles = (slides: readonly Slide[]): string[] => [...new Set(slides.flatMap((slide) => animationsIn(slide.elements).map((element) => element.src)))];
