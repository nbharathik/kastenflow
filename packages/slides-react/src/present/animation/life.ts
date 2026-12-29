// What a slide of the show tells the living animations on it: which slide this is, the step it is at, and whether it is on the screen or
// only got ready. A context, because an animation is drawn deep inside the slide, in its picture's own box.

import { createContext } from "react";

import type { AnimationChannel } from "./channel.ts";

export interface SlideLife {
  slideId: string;
  /** The step of the slide, from 0. */
  step: number;
  /** The slide is on the screen; false while it is got ready next to it. */
  live: boolean;
  channel: AnimationChannel;
}

export const LifeOfSlide = createContext<SlideLife | null>(null);
