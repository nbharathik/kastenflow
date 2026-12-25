// A page whose code leads its own frame to load again and again would flicker,
// and work, for ever. This counts how often it started: more than `limit`
// times within `withinMs`, and the frame is taken out and says so.
//
// What counts is a document the door says has loaded, and a frame that was
// made while the one before it had not finished loading. Going back and forth
// between tabs makes frames too, but those load.

export const MAX_STARTS = 3;
export const STARTS_WITHIN_MS = 15_000;
/** After this long without a loaded document, the page is said to be still starting. */
export const SLOW_START_MS = 10_000;

export interface StartGuard {
  /** A frame was made. True when that is one start too many. */
  started(now: number): boolean;
  /** The door says that the page's document loaded. True when that is one start too many. */
  loaded(now: number): boolean;
  /** A person asked for it again, or the code changed: it starts from nothing. */
  reset(): void;
}

/** Pages that tried to leave their frame, by what they are and the code they had. Each start is a new try, so they wait for a person. */
const left = new Set<string>();
export const noteLeft = (page: string): void => void left.add(page);
export const hasLeft = (page: string): boolean => left.has(page);
export const forgetLeft = (page: string): void => void left.delete(page);

export function startGuard(limit = MAX_STARTS, withinMs = STARTS_WITHIN_MS): StartGuard {
  let times: number[] = [];
  /** A frame was made and nothing has loaded in it yet. */
  let waiting = false;
  const count = (now: number): boolean => {
    times = [...times.filter((at) => now - at < withinMs), now];
    return times.length > limit;
  };
  return {
    started(now) {
      const before = waiting;
      waiting = true;
      return before && count(now);
    },
    loaded(now) {
      waiting = false;
      return count(now);
    },
    reset() {
      times = [];
      waiting = false;
    },
  };
}
