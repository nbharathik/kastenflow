// Where a talk is, kept beside the page while it runs and forgotten when it is ended. What is left there is a talk that was cut off (the
// app or the computer went down), and showing that deck again goes on where the audience was, with the clock it had. A storage that
// refuses is not an error: the show then begins where it always did.

import type { Deck } from "@kasten-slides/wasm";

export interface LeftOff {
  /** The slide that was on the screen, and how many of its steps. */
  slide: string;
  step: number;
  /** When the talk began, in milliseconds: the presenter's window keeps its timer by it. */
  since: number;
}

const KEY = "kasten-slides-show-place";

/** A talk cut off longer ago than this is over: the same deck is then another talk. */
export const GOES_ON_MS = 2 * 60 * 60 * 1000;

const isNumber = (value: unknown): value is number => typeof value === "number" && Number.isFinite(value);

/** Keeps the place of the talk with this deck. Only one is kept: there is one show at a time. */
export function keepPlace(deck: string, place: LeftOff, now = Date.now(), storage?: Storage): void {
  try {
    (storage ?? localStorage).setItem(KEY, JSON.stringify({ deck, ...place, at: now }));
  } catch {
    // Full, or refused: a talk that is cut off begins again.
  }
}

/** The talk was ended, so there is nothing to go on with. */
export function forgetPlace(storage?: Storage): void {
  try {
    (storage ?? localStorage).removeItem(KEY);
  } catch {
    // Refused: nothing was kept either.
  }
}

/** Where a talk with this deck was cut off, when that was not long ago and its slide is still shown; null otherwise. */
export function placeLeft(deck: Deck, now = Date.now(), storage?: Storage): LeftOff | null {
  try {
    const kept = JSON.parse((storage ?? localStorage).getItem(KEY) ?? "null") as Record<string, unknown> | null;
    if (kept?.deck !== deck.id) return null;
    const { slide, step, since, at } = kept;
    if (typeof slide !== "string" || !isNumber(step) || !isNumber(since) || !isNumber(at)) return null;
    if (at > now || now - at > GOES_ON_MS) return null;
    return deck.slides.some((one) => one.id === slide && !one.hidden) ? { slide, step, since } : null;
  } catch {
    return null;
  }
}
