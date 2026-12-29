// A look being tried on the slide that is shown: a theme, colours or a layout under the pointer, or reached with the arrows. The deck is
// not changed. The canvas draws what is tried in place of the slide until it is kept or left.

import type { Deck } from "@kasten-slides/wasm";
import { useSyncExternalStore } from "react";

import type { EditorSession } from "../session/session.ts";
import "./try-look.css";

/** The deck as it would look: the shown slide with the look on it. Every other slide may be missing. */
export type Tried = Pick<Deck, "theme" | "slides" | "size" | "present"> & {
  /** Something on the slide stands elsewhere than in the deck, so the frames and handles over the slide would be wrong. */
  moved?: boolean;
};

class Trying {
  private tried: Tried | null = null;
  private readonly listeners = new Set<() => void>();

  get = (): Tried | null => this.tried;

  set(tried: Tried | null): void {
    if (tried === this.tried) return;
    this.tried = tried;
    for (const listener of [...this.listeners]) listener();
  }

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };
}

const held = new WeakMap<EditorSession, Trying>();

/** The look being tried in this editor. */
export function tryingOf(session: EditorSession): Trying {
  let trying = held.get(session);
  if (!trying) held.set(session, (trying = new Trying()));
  return trying;
}

/** What is tried now, or null: the canvas follows it. */
export function useTried(session: EditorSession): Tried | null {
  const trying = tryingOf(session);
  return useSyncExternalStore(trying.subscribe, trying.get, trying.get);
}
