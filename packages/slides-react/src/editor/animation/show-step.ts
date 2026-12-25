// Which animation plays in its place on the canvas, and at which step it is asked to stand. A moment of the editor, not part of the deck.
// It draws nothing: the player on the canvas listens to it, and the panel's step names, a double click and the Play button write it.

import { useSyncExternalStore } from "react";

export interface PlayingHere {
  slideId: string;
  elementId: string;
  /** The step of the animation (from 0) to go to and stand at the end of; left out, it plays from the beginning. */
  step?: number;
}

/** A moment of an animation: a step and the seconds in it (the package's `Moment`, without loading the package). */
export interface StandsAt {
  step: number;
  time: number;
  carried?: number;
}

let playing: PlayingHere | null = null;
let stands: { elementId: string; at: StandsAt } | null = null;
const listeners = new Set<() => void>();

function set(next: PlayingHere | null): void {
  if (next === playing) return;
  if (next?.elementId !== playing?.elementId) stands = null;
  playing = next;
  for (const listener of [...listeners]) listener();
}

/** Plays an animation in its place. Every call is a new object, so that asking for the same step again is heard too. */
export const playHere = (slideId: string, elementId: string, step?: number): void => set(step === undefined ? { slideId, elementId } : { slideId, elementId, step });

/** Ends the playing: the picture is its still again. With an id, only when that one is playing. */
export function stopHere(elementId?: string): void {
  if (elementId === undefined || playing?.elementId === elementId) set(null);
}

/** Shows one step of an animation in its place. The slide may be left out when the animation plays already. */
export const showStep = (elementId: string, step: number, slideId?: string): void => playHere(slideId ?? playing?.slideId ?? "", elementId, step);

export const playingNow = (): PlayingHere | null => playing;

export function subscribePlaying(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export const usePlaying = (): PlayingHere | null => useSyncExternalStore(subscribePlaying, playingNow, () => null);

/** The step the canvas was asked to show for this element, or null. */
export function useShownStep(elementId: string | undefined): number | null {
  const now = usePlaying();
  return now && now.elementId === elementId ? (now.step ?? null) : null;
}

/** The player on the canvas says where it stands, as often as it likes: nothing is drawn again for it. */
export function tellMoment(elementId: string, at: StandsAt): void {
  if (playing?.elementId === elementId) stands = { elementId, at };
}

/** Where the player on the canvas stands, or null when this one does not play. */
export const momentOf = (elementId: string): StandsAt | null => (stands?.elementId === elementId ? stands.at : null);
