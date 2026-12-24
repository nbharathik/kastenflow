import type { RevealApi } from "reveal.js";

export interface Size {
  w: number;
  h: number;
}

/** The scale at which a slide of `deck` units fills `view` pixels as far as it can without passing an edge by a pixel; null while either has no size. */
export function fitScale(view: Size, deck: Size, min?: number, max?: number): number | null;
/** The transform of the slides with the scale that fits; null when it already is that, or has no layout in it. */
export function fitTransform(transform: string, view: Size, deck: Size, min?: number, max?: number): string | null;
/** Keeps the slides to their screen, whatever changes about it. `deck` is read when used. Returns how to stop. */
export function keepFit(reveal: RevealApi, deck: () => Size): () => void;
