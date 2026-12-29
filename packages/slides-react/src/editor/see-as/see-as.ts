// "See it as…": the slide as others will see it, in greyscale, with red-green colour blindness, on a pale projector or from the back
// row. It is a look laid over the slide being edited and nothing else: the deck, the thumbnails, the show and every export stay as they
// are. It is kept with the editor's window, so it ends when the deck is closed.

import { useSyncExternalStore } from "react";

import type { EditorUi } from "../ui-state.ts";

export type SeeAsName = "grey" | "deuteranopia" | "protanopia" | "projector" | "back-row";

export interface SeeAsLook {
  name: SeeAsName;
  label: string;
  /** What the chip on the slide says, and a screen reader hears. */
  says: string;
  /** The nine numbers red, green and blue are mixed by, a row for each colour that comes out. */
  matrix?: readonly number[];
  /** What light is left on the wall where the slide is black: every colour is that much paler. */
  pale?: number;
}

/** The colour matrices are those of Machado, Oliveira and Fernandes (2009) for full strength, on linear light. */
export const LOOKS: readonly SeeAsLook[] = [
  { name: "grey", label: "In greyscale", says: "Seen in greyscale", matrix: [0.2126, 0.7152, 0.0722, 0.2126, 0.7152, 0.0722, 0.2126, 0.7152, 0.0722] },
  { name: "deuteranopia", label: "With green-blind eyes", says: "Seen with green-blind eyes", matrix: [0.367322, 0.860646, -0.227968, 0.280085, 0.672501, 0.047413, -0.01182, 0.04294, 0.968881] },
  { name: "protanopia", label: "With red-blind eyes", says: "Seen with red-blind eyes", matrix: [0.152286, 1.052583, -0.204868, 0.114503, 0.786281, 0.099216, -0.003882, -0.048116, 1.051998] },
  { name: "projector", label: "On a pale projector", says: "Seen on a pale projector", pale: 0.4 },
  { name: "back-row", label: "From the back row", says: "Seen from the back row" },
];

/** How wide the slide is from the back row, in pixels: a screen three metres wide, twenty metres away, seen from where a laptop's user sits. */
export const BACK_ROW = 340;

export const lookOf = (name: SeeAsName | null): SeeAsLook | null => LOOKS.find((look) => look.name === name) ?? null;

interface Seen {
  name: SeeAsName | null;
  listeners: Set<() => void>;
  /** From the back row: the zoom to go back to, and what stops following the zoom. */
  before: "fit" | number;
  unfollow: (() => void) | null;
}

const kept = new WeakMap<EditorUi, Seen>();

function seen(ui: EditorUi): Seen {
  let now = kept.get(ui);
  if (!now) kept.set(ui, (now = { name: null, listeners: new Set(), before: "fit", unfollow: null }));
  return now;
}

/** How the slide is seen now; null is as it is. */
export const seenAs = (ui: EditorUi): SeeAsName | null => seen(ui).name;

/** Shows the slide as `name` sees it, or as it is with null. `slideWidth` is for the back row, which is a small size and no filter. */
export function seeAs(ui: EditorUi, name: SeeAsName | null, slideWidth: number): void {
  const now = seen(ui);
  if (name === now.name) return;
  if (now.unfollow) {
    now.unfollow();
    now.unfollow = null;
    ui.setZoom(now.before);
  }
  if (name === "back-row") {
    now.before = ui.state.zoom;
    ui.setZoom(BACK_ROW / slideWidth);
    const small = ui.state.zoom;
    // Another zoom is a step up from the back row: it stays, and the look is over.
    now.unfollow = ui.subscribe(() => {
      if (ui.state.zoom === small) return;
      now.unfollow?.();
      now.unfollow = null;
      tell(now, null);
    });
  }
  tell(now, name);
}

function tell(now: Seen, name: SeeAsName | null): void {
  now.name = name;
  for (const listener of [...now.listeners]) listener();
}

export function useSeenAs(ui: EditorUi): SeeAsName | null {
  const subscribe = (listener: () => void): (() => void) => {
    const { listeners } = seen(ui);
    listeners.add(listener);
    return () => listeners.delete(listener);
  };
  return useSyncExternalStore(subscribe, () => seenAs(ui), () => seenAs(ui));
}
