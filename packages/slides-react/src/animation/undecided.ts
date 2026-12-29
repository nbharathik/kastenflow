// An animation the assistant made of things on a slide stands beside them until the person decides: the animation's picture carries
// `x-replaces`, the ids of the elements it would take the place of. Nothing is taken away before that, and nothing stands twice: whatever
// draws a slide shows one of the two. A talk, a thumbnail and an export show the original, which the person made; the editor shows the
// animation, or the original on request. This works that out from the slide alone and loads nothing.

import type { Deck, Element, Slide } from "@kasten-slides/wasm";

import { type Picture, animationOf, beginsAt, isAnimation } from "./use.ts";

/** The field of an animation's picture that names the elements it would replace. */
export const REPLACES_KEY = "x-replaces";

/** An animation waiting for a decision, and the elements on the slide it would replace. */
export interface Replacement {
  animation: Picture;
  originals: string[];
}

/** Which of the two is looked at. */
export type Look = "animation" | "original";

/** What the field says; a field that is not a list of ids counts as none. */
export function replacesOf(element: Element): string[] {
  const value = (element as unknown as Record<string, unknown>)[REPLACES_KEY];
  return Array.isArray(value) ? [...new Set(value.filter((id): id is string => typeof id === "string"))] : [];
}

const NONE: readonly Replacement[] = [];
const cache = new WeakMap<Slide, readonly Replacement[]>();

/** The animations of a slide nobody has decided about. One whose originals are all gone is an ordinary animation. */
export function replacementsOn(slide: Slide): readonly Replacement[] {
  const known = cache.get(slide);
  if (known) return known;
  const asking: { animation: Picture; wants: string[]; around: ReadonlySet<string> }[] = [];
  // Each element with the groups that hold it, outermost first.
  const holders = new Map<string, string[]>();
  const walk = (list: readonly Element[], path: string[]): void => {
    for (const element of list) {
      holders.set(element.id, path);
      const wants = isAnimation(element) ? replacesOf(element) : [];
      if (wants.length > 0 && isAnimation(element)) asking.push({ animation: element, wants, around: new Set([...path, element.id]) });
      if (element.type === "group") walk(element.children, [...path, element.id]);
    }
  };
  walk(slide.elements ?? [], []);
  const found = asking.flatMap(({ animation, wants, around }) => {
    // Never itself or a group it is in: that would take the animation away with its original.
    const there = new Set(wants.filter((id) => holders.has(id) && !around.has(id)));
    // What a named group holds goes with the group.
    const originals = [...there].filter((id) => !holders.get(id)?.some((group) => there.has(group)));
    return originals.length > 0 ? [{ animation, originals }] : [];
  });
  const result = found.length > 0 ? found : NONE;
  cache.set(slide, result);
  return result;
}

/** Whether two animations are made of the same thing: only one of them can stay. */
export const rivals = (one: Replacement, other: Replacement): boolean => one.animation.id !== other.animation.id && one.originals.some((id) => other.originals.includes(id));

/** The slide without these elements; a group left empty goes with them. The rest stay the same objects. */
function without(elements: readonly Element[], gone: ReadonlySet<string>): Element[] {
  return elements.flatMap((element): Element[] => {
    if (gone.has(element.id)) return [];
    if (element.type !== "group") return [element];
    const children = without(element.children, gone);
    if (children.length === element.children.length && children.every((child, i) => child === element.children[i])) return [element];
    return children.length > 0 ? [{ ...element, children }] : [];
  });
}

/** The last click anything among these elements waits for. */
export function lastClick(elements: readonly Element[]): number {
  let last = 0;
  const walk = (value: unknown): void => {
    if (Array.isArray(value)) return value.forEach(walk);
    if (value === null || typeof value !== "object") return;
    const o = value as Record<string, unknown>;
    for (const key of ["stepStates", "stepFx"]) if (o[key] && typeof o[key] === "object") last = Math.max(last, ...Object.keys(o[key]).map(Number).filter(Number.isFinite));
    // A paragraph that comes with a click.
    if (Array.isArray(o.runs) && typeof o.step === "number") last = Math.max(last, o.step);
    if (o.type === "code" && Array.isArray(o.focus)) last = Math.max(last, o.focus.length);
    if (o.type === "image" && isAnimation(o as unknown as Element)) {
      const { start, steps } = animationOf(o as unknown as Picture);
      if (start !== "never") last = Math.max(last, beginsAt(o as unknown as Picture) + Math.max(steps.length - 1, 0));
    }
    for (const inner of Object.values(o)) walk(inner);
  };
  walk(elements);
  return last;
}

/**
 * How many clicks the slide has once `gone` are away: as many as before, except that clicks only they needed go with them. Clicks the
 * person added beyond what anything needs are left alone.
 */
export function clicksWithout(slide: Slide, gone: ReadonlySet<string>): number {
  const steps = slide.steps ?? 0;
  if (lastClick(slide.elements) !== steps) return steps;
  return Math.min(steps, lastClick(without(slide.elements, gone)));
}

/** The ids that are not drawn, for what is looked at of each animation. */
export function hiddenOn(slide: Slide, look: (animation: string) => Look = () => "original"): ReadonlySet<string> {
  const all = replacementsOn(slide);
  const hidden = new Set<string>();
  all.forEach((one, i) => {
    // Of several animations of the same thing the last is the one looked at.
    const later = all.slice(i + 1).some((other) => rivals(one, other));
    if (look(one.animation.id) === "original" || later) hidden.add(one.animation.id);
    else for (const id of one.originals) hidden.add(id);
  });
  return hidden;
}

/**
 * The slide with one of the two where an animation waits for a decision: the original, unless `look` says otherwise. A slide where nothing
 * waits is given back as it is.
 */
export function undecided(slide: Slide, look?: (animation: string) => Look): Slide {
  const hidden = hiddenOn(slide, look);
  if (hidden.size === 0) return slide;
  const elements = without(slide.elements, hidden);
  return { ...slide, elements, ...(slide.steps ? { steps: clicksWithout(slide, hidden) } : {}) };
}

/** The deck as it is shown and exported: every slide with its originals. The same deck when nothing waits for a decision. */
export function decidedDeck(deck: Deck): Deck {
  const slides = deck.slides.map((slide) => undecided(slide));
  return slides.some((slide, i) => slide !== deck.slides[i]) ? { ...deck, slides } : deck;
}
