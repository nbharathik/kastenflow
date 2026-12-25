// What the panel, the commands and the dialogs of an animation have in common: which one is picked, and the changes to it. Every change is
// one operation of the engine, so one step of undo.

import type { Slide, Theme } from "@kasten-slides/wasm";
import type { AnimationTheme } from "@kasten-slides/animation";

import { ANIMATION_KEY, animationOf, animationsIn, isAnimation, type Picture } from "../../animation/use.ts";
import { colorOf, layoutOf } from "../../theme/index.ts";
import type { Patch } from "../session/elements.ts";
import { findElement } from "../session/scope.ts";
import type { EditorSession } from "../session/session.ts";
import type { EditorState } from "../session/types.ts";
import type { EditorUi } from "../ui-state.ts";

/** An animation on a slide, by where it is. */
export interface Place {
  slideId: string;
  id: string;
}

/** The animation at a place, when it is still there. */
export function animationAt(state: Pick<EditorState, "deck">, { slideId, id }: Place): Picture | undefined {
  const slide = state.deck.slides.find((s) => s.id === slideId);
  const element = slide && findElement(slide.elements, id);
  return isAnimation(element) ? element : undefined;
}

/** The picked animation, when it is the only thing picked. */
export function pickedAnimation(state: EditorState): (Place & { element: Picture }) | undefined {
  const id = state.selection.length === 1 ? state.selection[0] : undefined;
  if (id === undefined) return undefined;
  const place = { slideId: state.slideId, id };
  const element = animationAt(state, place);
  return element && { ...place, element };
}

function patchOne(session: EditorSession, slide: string, id: string, patch: Patch): void {
  session.run(() => session.core.apply("patch_elements", { slide, patches: [{ id, patch }] }));
}

/** Changes how the animation behaves on its slide; `null` takes a part away. */
export const patchUse = (session: EditorSession, { slideId, id }: Place, use: Patch): void => patchOne(session, slideId, id, { [ANIMATION_KEY]: use });

export const patchSource = (session: EditorSession, { slideId, id }: Place, src: string): void => patchOne(session, slideId, id, { src });

const alike = (a: readonly number[], b: readonly number[]): boolean => a.length === b.length && a.every((step, i) => step === b[i]);

/** Whether a slide goes through all the steps of a file that wait for a click. One without clicks between is listed as none. */
const goesThroughAll = (steps: readonly number[], all: readonly number[]): boolean => alike(steps, all) || (steps.length === 0 && all.length <= 1);

/** After the steps of a file changed: wherever the deck went through all of them it goes through all of the new ones. Where somebody chose steps, their choice stays. */
export function followSteps(session: EditorSession, src: string, before: readonly number[], after: readonly number[]): void {
  if (alike(before, after)) return;
  const changes = session.deck.slides.flatMap((slide) => {
    const patches = animationsIn(slide.elements)
      .filter((element) => element.src === src && goesThroughAll(animationOf(element).steps, before))
      .map((element) => ({ id: element.id, patch: { [ANIMATION_KEY]: { steps: after.length > 1 ? [...after] : null } } }));
    return patches.length > 0 ? [["patch_elements", { slide: slide.id, patches }] satisfies ["patch_elements", object]] : [];
  });
  if (changes.length > 0) session.run(() => session.core.applyBatch(changes));
}

/** Gives the deck a file of its own with the same program, and puts it in the place of the old one. */
export async function copyForDeck(session: EditorSession, place: Place): Promise<void> {
  const { animations, notify } = session.host;
  const element = animationAt(session.state, place);
  if (!element || !animations?.create) return;
  try {
    const { text } = await animations.open(element.src);
    const { readAnimation } = await import("@kasten-slides/animation/file");
    const src = await animations.create({ title: readAnimation(text).settings.title, text });
    // It may have been taken away, or given another file, while the copy was made.
    if (animationAt(session.state, place)?.src !== element.src) return;
    patchSource(session, place, src);
    notify?.("This slide has its own copy now.");
  } catch (error) {
    notify?.(`The copy could not be made. ${why(error)}`, "failed");
  }
}

export const why = (error: unknown): string => (error instanceof Error ? error.message : String(error));

/** The colours and letters an animation has on this slide. */
export async function lookOn(theme: Theme, slide: Slide | undefined): Promise<AnimationTheme> {
  const { lookOf } = await import("../../animation/look.ts");
  const background = slide?.background ?? (slide && layoutOf(theme, slide.layout)?.background);
  return lookOf(theme, colorOf(theme, background?.color ?? "bg1"));
}

// A dialog is opened by its name only: what it was opened for is left here, and it reads it once.
const places = new WeakMap<EditorUi, Place>();
export function openFor(ui: EditorUi, dialog: "animation-code" | "animation-film", { slideId, id }: Place): void {
  places.set(ui, { slideId, id });
  ui.openDialog(dialog);
}
export const placeOf = (ui: EditorUi): Place | undefined => places.get(ui);
