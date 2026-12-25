// A deck with living animations as an ordinary deck: each animation gives way to pictures of itself, and nothing that makes a file needs
// to know of animations. For steps the pictures lie one above the other in the animation's box, each shown only at its own steps of the
// slide, so "each step is a page" does the rest. This only decides what stands where; the pictures are made in animation-studio.ts.

import type { Deck, Element, Slide, StepFx, StepState } from "@kasten-slides/wasm";

import { type Picture, animationsIn, beginsAt, isAnimation, showingAt } from "../animation/use.ts";
import { stateAt } from "../render/steps.ts";

/** What an animation becomes: its still, a picture of each of its steps, or a film with the still as its poster. */
export type AnimationsAs = "still" | "steps" | "film";

/** The pictures of an animation, by the names they have among the export's pictures. */
export interface Drawn {
  still: string;
  /** Each of its steps as it stands at its end. Left out, it is its still at every step. */
  steps?: readonly string[] | undefined;
  /** How it stands before its click. */
  waits?: string | undefined;
  film?: Film | undefined;
  /** What it shows, for an element that says nothing of it. */
  alt?: string | undefined;
}

export interface Film {
  src: string;
  seconds: number;
  loop: boolean;
  /** A GIF is a picture that moves by itself; an MP4 is played by the program that shows the file. */
  kind: "mp4" | "gif";
}

type States = Record<number, StepState>;

/** The `stepStates` that say these states, step by step from 0; nothing when it is always there. */
function statesOf(list: readonly StepState[]): States | undefined {
  const out: States = {};
  list.forEach((state, step) => {
    if (state !== (step === 0 ? "normal" : list[step - 1])) out[step] = state;
  });
  return Object.keys(out).length > 0 ? out : undefined;
}

const upTo = (steps: number): number[] => Array.from({ length: steps + 1 }, (_, step) => step);

function withStates<T extends Element>(element: T, states: States | undefined): T {
  const { stepStates: _states, stepFx: _fx, ...rest } = element;
  return (states ? { ...rest, stepStates: states } : rest) as unknown as T;
}

/** The animation as a picture of this name. How it behaved is no longer of use. */
function pictureOf(element: Picture, src: string, drawn: Drawn): Picture {
  const { animation: _how, ...rest } = element as Picture & { animation?: unknown };
  return { ...rest, src, ...(element.alt || !drawn.alt ? {} : { alt: drawn.alt }) };
}

/** The picture an animation shows at a step of its slide. */
function shownAt(element: Picture, step: number, drawn: Drawn): string {
  const { steps } = drawn;
  if (!steps || steps.length === 0) return drawn.still;
  const now = showingAt(element, step);
  if (now.kind === "waits") return drawn.waits ?? drawn.still;
  return now.kind === "step" ? (steps[Math.min(now.step, steps.length - 1)] as string) : drawn.still;
}

/** The pictures that stand for an animation on a slide of so many steps, one above the other; hidden stays hidden and dimmed dimmed. */
export function picturesOf(element: Picture, steps: number, drawn: Drawn): Picture[] {
  const shown = upTo(steps).map((step) => shownAt(element, step, drawn));
  const names = [...new Set(shown)];
  if (names.length === 1) return [pictureOf(element, names[0] as string, drawn)];
  const own = upTo(steps).map((step) => stateAt(element, step));
  return names
    .map((name) => ({ name, states: own.map((state, step) => (shown[step] === name ? state : "hidden")) }))
    .filter(({ states }) => states.some((state) => state !== "hidden"))
    .map(({ name, states }, i) => ({ ...withStates(pictureOf(element, name, drawn), statesOf(states)), id: i === 0 ? element.id : `${element.id}-${i + 1}` }));
}

/** Replaces elements, in groups too, by what `change` makes of each. */
function changed(elements: readonly Element[], change: (element: Element) => Element[]): Element[] {
  return elements.flatMap((element) => (element.type === "group" ? change({ ...element, children: changed(element.children, change) }) : change(element)));
}

/** The steps of a slide at which something on it changes. */
function busySteps(elements: readonly Element[], steps: number): Set<number> {
  const busy = new Set<number>();
  for (const element of elements) {
    for (let step = 1; step <= steps; step++) if (stateAt(element, step) !== stateAt(element, step - 1)) busy.add(step);
    for (const step of Object.keys(element.stepFx ?? {}).map(Number)) if (step > 0 && step <= steps) busy.add(step);
    if (element.type === "code") element.focus?.forEach((_, i) => i < steps && busy.add(i + 1));
    if (element.type === "group") for (const step of busySteps(element.children, steps)) busy.add(step);
  }
  return busy;
}

/**
 * The slide without the steps that were only the animation's: once it is one picture, they would be the same page again and again.
 * `at` tells the step that shows what a step of the slide showed. The steps of a code block are its first ones, so they keep their places.
 */
export function withoutIdleSteps(slide: Slide): { slide: Slide; at(step: number): number; kept(step: number): boolean } {
  const steps = slide.steps ?? 0;
  const busy = busySteps(slide.elements, steps);
  const left = [0, ...[...busy].sort((a, b) => a - b)];
  const at = (step: number): number => left.filter((one) => one <= step).length - 1;
  const kept = (step: number): boolean => left.includes(step);
  if (left.length === steps + 1) return { slide, at, kept };
  const elements = changed(slide.elements, (element) => {
    if (!element.stepStates && !element.stepFx) return [element];
    const fx = Object.entries(element.stepFx ?? {}).filter(([step]) => kept(Number(step)));
    const next = withStates(element, statesOf(left.map((step) => stateAt(element, step))));
    return [fx.length > 0 ? ({ ...next, stepFx: Object.fromEntries(fx.map(([step, how]) => [at(Number(step)), how])) as Record<number, StepFx> } as Element) : next];
  });
  return { slide: { ...slide, steps: left.length - 1, elements }, at, kept };
}

/** What a film adds to the element that plays it (read by crates/slides-pptx/src/film.rs). */
const filmed = (element: Picture, film: Film, click: boolean): Picture =>
  (film.kind === "gif" ? { ...element, src: film.src } : { ...element, film: { src: film.src, seconds: film.seconds, loop: film.loop, click } }) as Picture;

/** The slide with its animations as pictures. `drawn` holds those of each element by its id; one that has none is left as it is. */
export function slideOfPictures(slide: Slide, drawn: ReadonlyMap<string, Drawn>): Slide {
  const animations = animationsIn(slide.elements).filter((element) => drawn.has(element.id));
  if (animations.length === 0) return slide;
  const steps = slide.steps ?? 0;
  const of = (element: Element): Drawn | undefined => (isAnimation(element) ? drawn.get(element.id) : undefined);
  const still = withoutIdleSteps({
    ...slide,
    elements: changed(slide.elements, (element) => {
      const pictures = of(element);
      return pictures ? picturesOf(element as Picture, steps, pictures) : [element];
    }),
  });
  const last = still.slide.steps ?? 0;
  const were = new Map(animations.map((element) => [element.id, element]));
  const elements = changed(still.slide.elements, (element) => {
    const was = were.get(element.id);
    const pictures = was && drawn.get(was.id);
    if (!was || !pictures) return [element];
    const picture = element as Picture;
    // On a slide that is one page the animation can be found again when the file comes back.
    const named = last === 0 ? ({ ...picture, animationFile: was.src, ...("animation" in was ? { animation: was.animation } : {}) } as Picture) : picture;
    const { film } = pictures;
    if (!film) return [named];
    // A film plays on the page where the animation begins, and starts with a click when that click is no page of its own.
    const from = Math.min(beginsAt(was), steps);
    const click = showingAt(was, steps).kind === "still" || (from > 0 && !still.kept(from));
    if (last === 0) return [filmed(named, film, click)];
    const page = still.at(from);
    const own = upTo(last).map((step) => stateAt(picture, step));
    if (own[page] === "hidden") return [named];
    const only = (here: boolean): States | undefined => statesOf(own.map((state, step) => ((step === page) === here ? state : "hidden")));
    return [withStates(picture, only(false)), { ...filmed(withStates(picture, only(true)), film, click), id: `${picture.id}-film` }];
  });
  return { ...still.slide, elements };
}

/** The deck with its animations as pictures; `drawn` holds, by slide id, those of its elements. */
export const deckOfPictures = (deck: Deck, drawn: ReadonlyMap<string, ReadonlyMap<string, Drawn>>): Deck => ({
  ...deck,
  slides: deck.slides.map((slide) => {
    const own = drawn.get(slide.id);
    return own ? slideOfPictures(slide, own) : slide;
  }),
});
