// Where the audience window is, as the views that draw it read it. reveal.js moves between slides; this holds
// the result, so React redraws only what a move changes.

import type { Position } from "./plan.ts";
import { samePosition } from "./plan.ts";

export interface PresentSnapshot {
  position: Position;
  /** Where it was on the slide before this one: that slide is still on view while the new one arrives. Null at the start. */
  before: Position | null;
  /** The overview of all slides is up. */
  overview: boolean;
  /** The black screen is up. */
  paused: boolean;
  /** The white screen is up. */
  white: boolean;
}

export class PresentStore {
  private current: PresentSnapshot;
  private readonly listeners = new Set<() => void>();

  constructor(position: Position) {
    this.current = { position, before: null, overview: false, paused: false, white: false };
  }

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => void this.listeners.delete(listener);
  };

  getSnapshot = (): PresentSnapshot => this.current;

  /** Takes a new state; nothing is told when it is the one held already. Returns whether it changed. */
  set(next: Omit<PresentSnapshot, "before">): boolean {
    const now = this.current;
    const moved = now.position.h !== next.position.h || now.position.v !== next.position.v;
    if (samePosition(now.position, next.position) && now.overview === next.overview && now.paused === next.paused && now.white === next.white) return false;
    this.current = { ...next, before: moved ? now.position : now.before };
    for (const listener of [...this.listeners]) listener();
    return true;
  }
}
