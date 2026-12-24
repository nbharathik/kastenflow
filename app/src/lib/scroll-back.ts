// Putting a scroll back where it was. What is scrolled fills in a moment
// after it opens (text, pictures, rows), so setting it once is not enough;
// and as soon as the reader moves, the scroll is theirs.

/** How long what opens may take to fill in, at most. */
const SETTLE_MS = 10_000;

/** What readers do to move by themselves. */
const MOVES = ["wheel", "touchstart", "pointerdown", "keydown"] as const;

/** Runs `moved` at the reader's next move. Returns how to stop listening. */
function onMove(moved: () => void): () => void {
  const stop = () => MOVES.forEach((type) => window.removeEventListener(type, run, true));
  const run = () => {
    stop();
    moved();
  };
  MOVES.forEach((type) => window.addEventListener(type, run, { capture: true, passive: true }));
  return stop;
}

/** The browser moves a scroll along with what grows above it, to keep the words in view: not while it is put back to where they will be. */
const still = (box: HTMLElement, on: boolean) => void (box.style.overflowAnchor = on ? "none" : "");

/** How far a box was scrolled, down and to the side. */
export interface Scrolled {
  top: number;
  left: number;
}

const isAt = (box: HTMLElement, { top, left }: Scrolled) => Math.abs(box.scrollTop - top) <= 1 && Math.abs(box.scrollLeft - left) <= 1;

/**
 * Scrolls each box in `spots` back, by its name: at once when it is there and big enough, else as soon as it is. `find`
 * gives the box of a name. Returns how to stop.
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
  const end = () => {
    clearTimeout(timer);
    cancelAnimationFrame(frame);
    unheard();
    held.forEach((box) => still(box, false));
  };
  const timer = setTimeout(end, SETTLE_MS);
  const unheard = onMove(end);
  put();
  return end;
}

/** Where a page is scrolled to. */
export interface PageSpot {
  scroll: number;
  /** How far into its text that is, when it is in the text. What stands above the text (a project's summary) takes a moment
   * to fill in, and may have another height by then: the way back is counted from the text. */
  into?: number;
}

/** How far down in `box` the text's column `room` starts. */
const startOf = (box: HTMLElement, room: HTMLElement) => room.getBoundingClientRect().top - box.getBoundingClientRect().top + box.scrollTop;

/** Where the page in `box` is scrolled to now; its text is in the column `room`. */
export function spotIn(box: HTMLElement, room: HTMLElement | null): PageSpot {
  const scroll = box.scrollTop;
  const into = room ? scroll - startOf(box, room) : 0;
  return into > 0 ? { scroll, into } : { scroll };
}

/**
 * Shows the page in `box` at `spot` from its first frame on, before its text is there: `room`, the column the text goes in,
 * is made tall enough. `filled` says that the text is in. What still fills in then moves nothing: the scroll goes along with
 * it, until the reader moves or something else scrolls the page. `end` ends it at once.
 */
export function holdScroll(box: HTMLElement, room: HTMLElement, { scroll, into }: PageSpot): { filled: () => void; end: () => void } {
  let at = scroll;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const put = () => {
    at = into === undefined ? scroll : startOf(box, room) + into;
    if (Math.abs(box.scrollTop - at) > 1) box.scrollTop = at;
  };
  // Told after the page is laid out and before it is drawn, so nothing is seen to move.
  const heights = new ResizeObserver(put);
  const watch = () => [...box.children].forEach((part) => heights.observe(part));
  const parts = new MutationObserver(watch);
  const letGo = () => {
    clearTimeout(timer);
    unheard();
    box.removeEventListener("scroll", scrolled);
    heights.disconnect();
    parts.disconnect();
    still(box, false);
  };
  /** Something else scrolled the page, unless it is only too short yet to go all the way. */
  const scrolled = () => {
    const atEnd = box.scrollHeight - box.clientHeight - box.scrollTop <= 1;
    if (Math.abs(box.scrollTop - at) > 1 && !(atEnd && box.scrollTop < at)) letGo();
  };
  const unheard = onMove(letGo);
  const roomy = (height: string) => void (room.style.minHeight = height);

  roomy(`${(into ?? scroll) + box.clientHeight}px`);
  still(box, true);
  put();
  box.addEventListener("scroll", scrolled, { passive: true });
  watch();
  parts.observe(box, { childList: true });
  return {
    filled: () => {
      roomy("");
      timer ??= setTimeout(letGo, SETTLE_MS);
    },
    end: () => {
      letGo();
      roomy("");
    },
  };
}
