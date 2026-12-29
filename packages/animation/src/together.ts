// Two windows that show the same animation: the one a speaker uses leads, and the other does what it tells. What goes between them is
// small and plain, so it can go through whatever channel the two windows have.

import type { AnimationEvent, Moment, PointerMove } from "./player";
import { cleanEvent, isObject, num } from "./said";
import type { Stage, StageOptions, StageState } from "./stage";

export type Told = { kind: "at"; at: Moment; play: boolean } | { kind: "event"; event: AnimationEvent } | { kind: "pointer"; move: PointerMove };

/** How far apart the two may be before the second is put right, and how often the first says where it is, in seconds. */
const APART = 0.12;
const EVERY = 1;

/** What the leading view tells: give these to its options (or to `AnimationView` as `onState`, `onEvent` and `onPointer`). */
export function lead(tell: (told: Told) => void): Required<Pick<StageOptions, "onState" | "onEvent" | "onPointer">> {
  let last: { step: number; play: boolean; time: number; when: number } | null = null;
  return {
    onState({ phase, player }: StageState) {
      if (phase !== "live" || !player) return;
      const { step, time, carried, playing: play } = player;
      const when = performance.now() / 1000;
      const expected = last && last.time + (last.play ? when - last.when : 0);
      const same = last && last.step === step && last.play === play && Math.abs(time - expected!) < APART && when - last.when < EVERY;
      if (same) return;
      last = { step, play, time, when };
      tell({ kind: "at", at: { step, time, ...(carried !== undefined && { carried }) }, play });
    },
    onEvent: (event) => tell({ kind: "event", event }),
    onPointer: (move) => tell({ kind: "pointer", move }),
  };
}

/** Does in this view what the leading one told. What comes is checked: it was in another window. */
export function follow(stage: Stage, told: unknown): void {
  if (!isObject(told)) return;
  if (told.kind === "event") {
    const event = cleanEvent(told.event);
    if (event) stage.send(event);
  } else if (told.kind === "pointer" && isObject(told.move)) {
    const { move } = told;
    stage.pointer({ kind: String(move.kind).slice(0, 20), x: num(move.x), y: num(move.y), down: move.down === true });
  } else if (told.kind === "at" && isObject(told.at)) {
    const [step, time, carried, play] = [num(told.at.step), num(told.at.time), num(told.at.carried), told.play === true];
    const own = stage.state.phase === "live" ? stage.state.player : null;
    if (own && own.step === step && own.playing === play && Math.abs(own.time - time) < APART) return;
    stage.goTo(step, time, { play, carried, keep: own?.step === step });
  }
}
