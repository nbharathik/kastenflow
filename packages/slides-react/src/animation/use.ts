// A living animation on a slide is a picture element whose file is an `….animation.svg`; its `animation` field says how it behaves here
// (`AnimationUse` in crates/slides-core/src/model/animation.rs, which counts the slide's steps the same way). This reads the field and
// says which step of the animation shows at which step of the slide. It loads nothing of what plays an animation.

import type { AnimationUse, Element, Slide } from "@kasten-slides/wasm";

import { stateAt } from "../render/steps.ts";

export type Picture = Extract<Element, { type: "image" }>;

/** The field of an image element that holds how its animation behaves. */
export const ANIMATION_KEY = "animation";
/** The most steps a slide has. */
const MOST_STEPS = 50;

export const isAnimationPath = (path: string): boolean => (path.toLowerCase().split(/[?#]/)[0] as string).endsWith(".animation.svg");

export const isAnimation = (element: Element | undefined): element is Picture => element?.type === "image" && isAnimationPath(element.src);

const whole = (value: unknown): value is number => typeof value === "number" && Number.isInteger(value) && value >= 0;

/** How the animation behaves on its slide, with every part there; what cannot be read counts as left out. */
export function animationOf(element: Picture): Required<Omit<AnimationUse, "at" | "loop">> & { at: number | null; loop: boolean | null } {
  const raw = (element as unknown as Record<string, unknown>)[ANIMATION_KEY];
  const o = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  const values = o.values && typeof o.values === "object" ? Object.entries(o.values).filter((pair): pair is [string, string] => typeof pair[1] === "string") : [];
  return {
    start: o.start === "click" || o.start === "never" ? o.start : "auto",
    at: whole(o.at) ? o.at : null,
    steps: Array.isArray(o.steps) ? o.steps.filter(whole) : [],
    loop: typeof o.loop === "boolean" ? o.loop : null,
    values: Object.fromEntries(values),
  };
}

/** The slide's step at which the animation begins: never before the element is seen. */
export function beginsAt(element: Picture): number {
  const { start, at } = animationOf(element);
  let seen = 0;
  while (seen < MOST_STEPS && stateAt(element, seen) === "hidden") seen++;
  if (seen === MOST_STEPS && stateAt(element, seen) === "hidden") seen = 0;
  return Math.max(at ?? (start === "click" ? 1 : 0), seen);
}

/** What an animation shows at a step of its slide. */
export type Showing =
  /** A picture: it never starts by itself. */
  | { kind: "still" }
  /** It stands at its beginning and waits for its click. */
  | { kind: "waits" }
  /** This step of the animation; `last` when no later click of the slide is its own. */
  | { kind: "step"; step: number; last: boolean }
  /** All of it, from the beginning to the end, without a click between. */
  | { kind: "through" };

export function showingAt(element: Picture, slideStep: number): Showing {
  const { start, steps } = animationOf(element);
  if (start === "never") return { kind: "still" };
  const from = beginsAt(element);
  if (slideStep < from) return { kind: "waits" };
  if (steps.length === 0) return { kind: "through" };
  const place = Math.min(slideStep - from, steps.length - 1);
  return { kind: "step", step: steps[place] as number, last: place === steps.length - 1 };
}

/** The steps of a file that wait for a click in a show: the first, and each that the one before does not run into by itself. */
export const clickSteps = (steps: readonly { auto?: boolean }[] | undefined): number[] => (steps ?? []).flatMap((_, i) => (i === 0 || !steps?.[i - 1]?.auto ? [i] : []));

/** The animations among these elements, in groups too, with the group that holds each hidden or not left aside. */
export function animationsIn(elements: readonly Element[] | undefined): Picture[] {
  // A slide that is broken has no elements to look through; what draws it says so.
  return (elements ?? []).flatMap((element) => (element.type === "group" ? animationsIn(element.children) : isAnimation(element) ? [element] : []));
}

export const hasAnimations = (slides: readonly Slide[]): boolean => slides.some((slide) => animationsIn(slide.elements).length > 0);

/** The files of a deck's animations, each once. */
export const animationFiles = (slides: readonly Slide[]): string[] => [...new Set(slides.flatMap((slide) => animationsIn(slide.elements).map((element) => element.src)))];
