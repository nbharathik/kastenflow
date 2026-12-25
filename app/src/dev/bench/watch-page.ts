// What a person sees of a page while it opens, taken from the window itself and
// not from the app's own marks: when text can be read, how long no text stood
// there, how far things jumped, and how often the editor drew itself anew.

import type { EditorView } from "@milkdown/kit/prose/view";

export interface Seen {
  /** Milliseconds in which no page's text was on the screen. */
  emptyMs: number;
  /** The layout shifts, added up (the browser's own measure). */
  shift: number;
  /** How often an editor was given a new state. */
  updates: number;
}

/** Enough of a page's text to tell it from another's. */
const START = 200;

const shownNow = (el: HTMLElement): boolean => {
  const { width, top, bottom } = el.getBoundingClientRect();
  return width > 0 && bottom > 0 && top < innerHeight && el.checkVisibility({ opacityProperty: true, visibilityProperty: true });
};

/** The page editor on the screen, if one is there and has text. */
export function shownEditor(): HTMLElement | null {
  return [...document.querySelectorAll<HTMLElement>(".ProseMirror")].find((el) => shownNow(el) && Boolean(el.textContent)) ?? null;
}

/** How the text on the screen starts, or null when no page's text is there. */
export function shownText(): string | null {
  return shownEditor()?.textContent?.slice(0, START) ?? null;
}

/** Runs `then` once the frame being made is drawn. */
function afterPaint(then: (time: number) => void): void {
  const channel = new MessageChannel();
  channel.port1.onmessage = () => {
    channel.port1.close();
    then(performance.now());
  };
  channel.port2.postMessage(null);
}

/** Adds up the time in which nothing stood there: what one frame showed stays on the screen until the next. */
export function emptyTime(from: number, shown: boolean): (time: number, shown: boolean) => number {
  let total = 0;
  let last = from;
  let was = shown;
  return (time, now) => {
    if (!was) total += time - last;
    last = time;
    was = now;
    return total;
  };
}

/** Resolves with the time at which a frame was drawn that has the text `right` asks for. */
export function whenShown(right: (text: string) => boolean, timeoutMs = 10_000): Promise<number> {
  const until = performance.now() + timeoutMs;
  return new Promise((resolve, reject) => {
    const look = () => {
      const text = shownText();
      if (text !== null && right(text)) return afterPaint(resolve);
      if (performance.now() > until) return reject(new Error(`The page's text was not shown within ${timeoutMs} ms`));
      requestAnimationFrame(look);
    };
    requestAnimationFrame(look);
  });
}

let counted = 0;
let counting: Promise<void> | null = null;

/** Counts every editor's updates from now on. The editor's code is fetched for it, so not before the first page is open. */
function countUpdates(): Promise<void> {
  return (counting ??= import("@milkdown/kit/prose/view").then(({ EditorView }) => {
    const proto = EditorView.prototype as Pick<EditorView, "updateState">;
    const { updateState } = proto;
    proto.updateState = function (this: EditorView, state) {
      counted++;
      updateState.call(this, state);
    };
  }));
}

/** Watches until `stop`, which gives what was seen. Start it with a page open. */
export async function watchPage(): Promise<{ stop(): Seen }> {
  await countUpdates();
  const before = counted;
  let shift = 0;
  const add = (list: PerformanceEntryList) => list.forEach((entry) => (shift += (entry as PerformanceEntry & { value: number }).value));
  // Chromium only: elsewhere the shift stays 0.
  const observer = new PerformanceObserver((list) => add(list.getEntries()));
  observer.observe({ type: "layout-shift" });
  let on = true;
  const count = emptyTime(performance.now(), shownText() !== null);
  const frame = () => {
    const shown = shownText() !== null;
    afterPaint((time) => {
      if (!on) return;
      count(time, shown);
      requestAnimationFrame(frame);
    });
  };
  requestAnimationFrame(frame);
  return {
    stop() {
      on = false;
      add(observer.takeRecords());
      observer.disconnect();
      return { emptyMs: count(performance.now(), shownText() !== null), shift, updates: counted - before };
    },
  };
}
