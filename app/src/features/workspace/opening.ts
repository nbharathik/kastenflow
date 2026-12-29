// What the window is drawing as it starts, noted in the vault's record until
// it stands there. A page that takes the whole window down leaves its note
// behind: the next start opens without it, or the window could never open again.

import type { Layout } from "./layout";
import { names, type Saved } from "./saved";
import { activeTab, forgetPath } from "./tabs";
import { keep, kept } from "./vault-window";

/** What says nothing of being drawn (a whiteboard, a deck) is taken to stand by then. */
const DRAWN_BY = 15_000;

interface Kept {
  layout: Layout;
  stack: string[];
  stackOpen: boolean;
}

let waiting = new Set<string>();
let timer: ReturnType<typeof setTimeout> | undefined;

function settled(): void {
  clearTimeout(timer);
  if (waiting.size === 0) return;
  waiting = new Set();
  keep({ opening: [] });
}

/** The kept tabs and side stack without what the last start went down with, and the paths left out. */
export function withoutFatal(record: Saved, { layout, stack, stackOpen }: Kept): Kept & { left: string[] } {
  const left = names(record.opening);
  const rest = stack.filter((path) => !left.includes(path));
  return { layout: left.reduce(forgetPath, layout), stack: rest, stackOpen: stackOpen && (rest.length > 0 || stack.length === 0), left };
}

/** Notes what is about to be drawn, before it is. */
export function opening({ layout, stack, stackOpen }: Kept): void {
  note([...layout.panes.map((pane) => activeTab(pane).place.path), ...(stackOpen ? stack : [])]);
}

/** Notes that the page at `path` is tried once more. */
export const openingAgain = (path: string): void => note([...waiting, path]);

function note(paths: readonly (string | undefined)[]): void {
  clearTimeout(timer);
  waiting = new Set(paths.filter((path): path is string => Boolean(path)));
  if (waiting.size > 0 || names(kept()?.opening).length > 0) keep({ opening: [...waiting] });
  if (waiting.size > 0) timer = setTimeout(settled, DRAWN_BY);
}

/** The page at `path` has its text: two frames later it has been drawn. */
export function pageShown(path: string): void {
  if (!waiting.has(path)) return;
  requestAnimationFrame(() =>
    requestAnimationFrame(() => {
      if (!waiting.delete(path)) return;
      if (waiting.size === 0) clearTimeout(timer);
      keep({ opening: [...waiting] });
    }),
  );
}

// Closed or loaded again before all was drawn: nothing went wrong. A window that goes down does not get to say this.
if (typeof window !== "undefined") window.addEventListener("pagehide", settled);
