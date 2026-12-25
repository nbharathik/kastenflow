// What the next click brings, in words: which slide comes next, and after how many more steps of this one.

import { slideTitle } from "../editor/dialogs/slide-title.ts";
import { type Plan, type Position, type Spot, move, samePosition, spotAt } from "./plan.ts";

export interface ComesNext {
  /** The slide after this one, as it appears; null at the end of the talk. */
  slide: Spot | null;
  title: string | null;
  /** The clicks this slide still has before that. */
  stepsLeft: number;
  line: string;
}

export function comesNext(plan: Plan, position: Position): ComesNext {
  const spot = spotAt(plan, position);
  const stepsLeft = spot ? spot.steps - spot.step : 0;
  const ended = spot ? { ...position, f: spot.steps - 1 } : position;
  const after = move(plan, ended, "right");
  const slide = samePosition(after, ended) ? null : spotAt(plan, after);
  const steps = stepsLeft === 0 ? "" : `after ${stepsLeft} more ${stepsLeft === 1 ? "step" : "steps"} here`;
  return { slide, title: slide ? slideTitle(slide.slide) : null, stepsLeft, line: steps };
}
