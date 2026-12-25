// Streamed text arrives in uneven pieces, far faster than a screen draws.
// Pieces wait here and reach the store together, once per frame, so an answer
// costs one render per frame however fast it comes. A large piece is let out
// over a few frames, a share of what waits each time, so words come in evenly
// and never fall more than a moment behind.

import { motionMs } from "../../lib/motion";
import type { ChatEvent } from "./types";

type Cancel = () => void;

function nextFrame(run: () => void): Cancel {
  if (typeof requestAnimationFrame === "function") {
    const id = requestAnimationFrame(run);
    return () => cancelAnimationFrame(id);
  }
  const id = setTimeout(run, 16);
  return () => clearTimeout(id);
}

/** How the items of a queue can be let out in parts. */
export interface Pace<T> {
  size(item: T): number;
  /** The first `n` of an item, and the rest. */
  cut(item: T, n: number): [T, T];
}

/** Up to this many letters come at once; of more, a share, but never less than `LEAST`. */
const AT_ONCE = 24;
const LEAST = 8;
const SHARE = 6;
/** More than this is an answer being caught up with, not one being read as it comes. */
const TOO_FAR = 4000;

/** How many of the `waiting` letters the next frame shows. */
export function share(waiting: number): number {
  return waiting <= AT_ONCE || waiting > TOO_FAR ? waiting : Math.max(LEAST, Math.ceil(waiting / SHARE));
}

const HIGH = /[\ud800-\udbff]/;

/** Streamed text, cut between letters. Only the last part carries the event's number: a number taken in once is not taken in again. */
export const TEXT_PACE: Pace<ChatEvent> = {
  size: (event) => event.text?.length ?? 0,
  cut(event, n) {
    const text = event.text ?? "";
    const at = HIGH.test(text[n - 1] ?? "") ? n + 1 : n;
    return [{ ...event, seq: undefined, text: text.slice(0, at) }, { ...event, text: text.slice(at) }];
  },
};

export class FrameQueue<T> {
  private items: T[] = [];
  private cancel: Cancel | null = null;

  constructor(
    private readonly apply: (items: T[]) => void,
    private readonly pace?: Pace<T>,
  ) {}

  push(item: T): void {
    this.items.push(item);
    this.cancel ??= nextFrame(() => this.frame());
  }

  /** Hands over what waits now; other events call this first, so the order holds. */
  flush(): void {
    this.cancel?.();
    this.cancel = null;
    if (this.items.length === 0) return;
    const items = this.items;
    this.items = [];
    this.apply(items);
  }

  private frame(): void {
    this.cancel = null;
    const { pace } = this;
    // Nobody watches a hidden window, and with motion off words do not trickle in.
    if (!pace || document.hidden || !motionMs(1)) return this.flush();
    const waiting = this.items.reduce((sum, item) => sum + pace.size(item), 0);
    let room = share(waiting);
    if (room >= waiting) return this.flush();
    const out: T[] = [];
    while (room > 0 && this.items.length > 0) {
      const item = this.items[0]!;
      const size = pace.size(item);
      if (size <= room) {
        out.push(this.items.shift()!);
        room -= size;
        continue;
      }
      const [now, later] = pace.cut(item, room);
      out.push(now);
      this.items[0] = later;
      break;
    }
    this.cancel = nextFrame(() => this.frame());
    this.apply(out);
  }
}
