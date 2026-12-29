// What the editor and the exports ask of a deck's animations; a show does not, so it is kept out of what every window loads.

import type { Slide } from "@kasten-slides/wasm";

import { animationsIn } from "./find.ts";

/** The steps of a file that wait for a click in a show: the first, and each that the one before does not run into by itself. */
export const clickSteps = (steps: readonly { auto?: boolean }[] | undefined): number[] => (steps ?? []).flatMap((_, i) => (i === 0 || !steps?.[i - 1]?.auto ? [i] : []));

export const hasAnimations = (slides: readonly Slide[]): boolean => slides.some((slide) => animationsIn(slide.elements).length > 0);
