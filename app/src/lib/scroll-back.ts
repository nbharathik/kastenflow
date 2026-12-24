// Putting a scroll back where it was. What is scrolled fills in a moment
// after it opens (text, pictures, rows), so setting it once is not enough;
// and as soon as the reader moves, the scroll is theirs.

/** How long what opens may take to fill in. */
const SETTLE_MS = 1500;

/** What readers do to move by themselves. */
const MOVES = ["wheel", "touchstart", "pointerdown", "keydown"] as const;

/** Runs `end` once: at the reader's next move, or when things have had the time to settle. Returns how to run it now. */
function untilSettled(end: () => void): () => void {
  const now = () => {
    clearTimeout(timer);
    MOVES.forEach((type) => window.removeEventListener(type, now, true));
    end();
  };
  const timer = setTimeout(now, SETTLE_MS);
  MOVES.forEach((type) => window.addEventListener(type, now, { capture: true, passive: true }));
  return now;
}

/** The browser moves a scroll along with what grows above it, so as to keep the words in view: not while it is put back to where they will be. */
const still = (box: HTMLElement, on: boolean) => void (box.style.overflowAnchor = on ? "none" : "");

/** How far a box was scrolled, down and to the side. */
export interface Scrolled {
  top: number;
  left: number;
}

const isAt = (box: HTMLElement, { top, left }: Scrolled) => Math.abs(box.scrollTop - top) <= 1 && Math.abs(box.scrollLeft - left) <= 1;

/**
 * Scrolls each box in `spots` back, by its name: at once when it is there and big enough, else as soon as it is, for a
 * moment. `find` gives the box of a name. Returns how to stop.
 */
export function scrollBack(spots: ReadonlyMap<string, Scrolled>, find: (name: string) => HTMLElement | null): () => void {
  if (spots.size === 0) return () => {};
  const waiting = new Map(spots);
  const held = new Set<HTMLElement>();
  let frame = 0;
  const put = () => {
    for (const [name, spot] of [...waiting]) {
      const box = find(name);
      if (!box) continue;
      if (!held.has(box)) still(box, true);
      held.add(box);
      if (!isAt(box, spot)) {
        box.scrollTop = spot.top;
        box.scrollLeft = spot.left;
      }
      if (isAt(box, spot)) waiting.delete(name);
    }
    if (waiting.size > 0) frame = requestAnimationFrame(put);
  };
  put();
  return untilSettled(() => {
    cancelAnimationFrame(frame);
    held.forEach((box) => still(box, false));
  });
}

/**
 * Shows `box` scrolled to `top` from its first frame on, before its text is there: `room`, the part the text goes in, is made
 * tall enough. `settle` says that the text is in: what still fills in (pictures, embeds) has a moment, or until the reader
 * moves. `end` ends it at once.
 */
export function holdScroll(box: HTMLElement, room: HTMLElement, top: number): { settle: () => void; end: () => void } {
  let settled: (() => void) | null = null;
  const release = () => {
    room.style.minHeight = "";
    still(box, false);
  };
  room.style.minHeight = `${top + box.clientHeight}px`;
  still(box, true);
  box.scrollTop = top;
  return {
    settle: () => void (settled ??= untilSettled(release)),
    end: () => (settled ?? release)(),
  };
}
