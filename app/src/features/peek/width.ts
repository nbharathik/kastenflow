// How wide the side peek is, kept for the window like the right panel's
// width. What it is beside keeps enough room to be used; where the window has
// too little for both, the peek lies over it.

import { create } from "zustand";

const KEY = "kasten.peek.width";
export const PEEK_WIDTH = { min: 380, max: 1200, initial: 600 } as const;
/** What the view beside keeps. */
const VIEW_MIN = 340;

const clamp = (width: number) => Math.round(Math.min(PEEK_WIDTH.max, Math.max(PEEK_WIDTH.min, width)));

function saved(): number {
  try {
    const width = Number(localStorage.getItem(KEY));
    return Number.isFinite(width) && width > 0 ? clamp(width) : PEEK_WIDTH.initial;
  } catch {
    return PEEK_WIDTH.initial;
  }
}

interface WidthState {
  width: number;
  /** `keep` stores it, at the end of a drag. */
  set(width: number, keep?: boolean): void;
}

export const usePeekWidth = create<WidthState>()((set) => ({
  width: saved(),
  set(width, keep = false) {
    set({ width: clamp(width) });
    if (!keep) return;
    try {
      localStorage.setItem(KEY, String(clamp(width)));
    } catch {
      // Storage can be off; the peek starts with its usual width next time.
    }
  },
}));

export interface Fit {
  width: number;
  /** Over the view, which keeps its width: there is too little room for both. */
  over: boolean;
}

/** What a peek of `width` gets in `room` (0: not measured yet). */
export function fitPeek(width: number, room: number): Fit {
  if (room <= 0) return { width, over: false };
  const beside = room - VIEW_MIN;
  if (beside >= PEEK_WIDTH.min) return { width: Math.min(width, beside), over: false };
  return { width: Math.min(width, room), over: true };
}
