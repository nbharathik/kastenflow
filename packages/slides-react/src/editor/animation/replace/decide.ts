// Deciding about an animation the assistant made of things on a slide: keep it, and the things go, or keep the things, and it goes. Either
// is one step of undo, so what was taken away comes back with it.

import type { Deck, DeckEngine, Slide } from "@kasten-slides/wasm";

import { type Replacement, REPLACES_KEY, clicksWithout, replacementsOn, rivals } from "../../../animation/undecided.ts";
import { marksOf } from "../../agent/marks.ts";
import type { EditorSession } from "../../session/session.ts";

export type Operation = Parameters<DeckEngine["applyBatch"]>[0][number];

const chosen = (slide: Slide, ids: readonly string[]): Replacement[] => replacementsOn(slide).filter((one) => ids.includes(one.animation.id));

function takeAway(slide: Slide, gone: ReadonlySet<string>): Operation[] {
  const steps = clicksWithout(slide, gone);
  return [
    ["delete_elements", { slide: slide.id, ids: [...gone] }],
    ...(steps < (slide.steps ?? 0) ? ([["set_slide_steps", { slide: slide.id, steps }]] as Operation[]) : []),
  ];
}

/** What keeps these animations of a slide: their originals go, and so does any other animation made of the same things. */
export function opsToKeep(slide: Slide, animations: readonly string[]): Operation[] {
  const all = replacementsOn(slide);
  // Of two that are kept at once and are made of the same thing, the later is the one that was looked at.
  const kept = chosen(slide, animations).filter((one, i, list) => !list.slice(i + 1).some((other) => rivals(one, other)));
  if (kept.length === 0) return [];
  const gone = new Set(kept.flatMap((one) => [...one.originals, ...all.filter((other) => rivals(one, other)).map((other) => other.animation.id)]));
  const [away, ...rest] = takeAway(slide, gone) as [Operation, ...Operation[]];
  return [away, ["patch_elements", { slide: slide.id, patches: kept.map((one) => ({ id: one.animation.id, patch: { [REPLACES_KEY]: null } })) }], ...rest];
}

/** What keeps the originals: the animations go. Their files stay with the deck's pictures. */
export function opsToDrop(slide: Slide, animations: readonly string[]): Operation[] {
  const dropped = chosen(slide, animations);
  return dropped.length === 0 ? [] : takeAway(slide, new Set(dropped.map((one) => one.animation.id)));
}

export function applyAll(session: EditorSession, operations: Operation[]): boolean {
  return operations.length > 0 && session.run(() => session.core.applyBatch(operations)) !== undefined;
}

export function keepAnimation(session: EditorSession, animation: string): void {
  if (applyAll(session, opsToKeep(session.slide, [animation]))) session.select([animation]);
}

export function keepOriginal(session: EditorSession, animation: string): void {
  const originals = chosen(session.slide, [animation]).flatMap((one) => one.originals);
  if (applyAll(session, opsToDrop(session.slide, [animation]))) session.select(originals);
}

/** The animations of a slide that wait, among `ids` (all of them when left out). */
export const waitingOn = (slide: Slide, ids?: readonly string[]): string[] => replacementsOn(slide).flatMap(({ animation }) => (!ids || ids.includes(animation.id) ? [animation.id] : []));

/** How many wait in the deck without being counted as marked work already. */
export const waitingUnmarked = (deck: Pick<Deck, "slides">): number => deck.slides.reduce((sum, slide) => sum + waitingOn(slide).filter((id) => !marksOf(slide).has(id)).length, 0);
