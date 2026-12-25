// Which moment of an animation belongs to a step of its slide: where it stands when the slide arrives, and what a click does to it.

import type { AnimationFile } from "@kasten-slides/animation/file";

import { type Picture, type Showing, animationOf, beginsAt, showingAt } from "../../animation/use.ts";

export interface Goal {
  step: number;
  /** Seconds into the step; left out with `end`. */
  time: number;
  end: boolean;
  play: boolean;
}

/** What it shows at a step of the slide. One that never starts by itself plays through once somebody has pressed Play. */
export function showsAt(element: Picture, slideStep: number): Showing {
  const now = showingAt(element, slideStep);
  return now.kind === "still" ? { kind: "through" } : now;
}

/** The step it has come to when this one is over: a step may run into the next without a click. */
export function lastOf(file: Pick<AnimationFile, "settings">, step: number): number {
  const steps = file.settings.steps ?? [];
  let at = step;
  while (steps[at]?.auto && at + 1 < steps.length) at++;
  return at;
}

const atEnd = (file: AnimationFile, step: number, play: boolean): Goal => ({ step, time: file.settings.steps?.[step]?.seconds ?? 0, end: true, play });
const BEGINNING: Goal = { step: 0, time: 0, end: false, play: false };

/**
 * Where it stands when its slide arrives: from its beginning when this is the step it begins at, and at the end of its step when the
 * person comes back over the slide or jumps into the middle. `endless` is one that goes on by itself; `calm` is without motion.
 */
export function arrival(element: Picture, file: AnimationFile, slideStep: number, { endless, calm, fresh = false }: { endless: boolean; calm: boolean; fresh?: boolean }): Goal {
  const now = showsAt(element, slideStep);
  if (now.kind === "waits") return BEGINNING;
  const step = now.kind === "step" ? now.step : 0;
  if (!calm && (fresh || slideStep === beginsAt(element))) return { step, time: 0, end: false, play: true };
  const last = now.kind === "step" ? lastOf(file, step) : Math.max((file.settings.steps?.length ?? 1) - 1, 0);
  return atEnd(file, last, endless && !calm);
}

/** What a click, forward or back, asks of it; null when the click is somebody else's. */
export function click(element: Picture, file: AnimationFile, from: number, to: number, { endless, calm }: { endless: boolean; calm: boolean }): Goal | null {
  const [was, now] = [showsAt(element, from), showsAt(element, to)];
  if (now.kind === "waits") return was.kind === "waits" ? null : BEGINNING;
  if (now.kind === "through") return was.kind === "through" ? null : arrival(element, file, to, { endless, calm, fresh: true });
  if (now.kind === "still" || (was.kind === "step" && was.step === now.step)) return null;
  if (to > from) return calm ? atEnd(file, lastOf(file, now.step), false) : { step: now.step, time: 0, end: false, play: true };
  return atEnd(file, lastOf(file, now.step), endless && !calm);
}

/** Whether it waits at the end of each step for the next click; without steps of the slide it plays through. */
export const holds = (element: Picture): boolean => showingAt(element, Number.MAX_SAFE_INTEGER).kind === "step" && animationOf(element).steps.length > 0;
