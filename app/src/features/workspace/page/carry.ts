// A page that goes on in another place of the window: a peek that becomes the
// full page, or moves between the side and the center. The new place makes an
// editor of its own; it goes on at the same scroll and caret, and what was
// typed can still be taken back there.

import type { CarriedUndo } from "../../pages/editor/carry-undo";
import { flushPath, pageFor, pageHistory, pageView, passTyping, type PageView } from "./open-page";

interface Carried {
  view: PageView | null;
  undo: CarriedUndo | null;
  at: number;
}

/** Longer than any page takes to open: what nobody took by then belongs to a page that was left. */
const FRESH_MS = 5000;
const carried = new Map<string, Carried>();

const fresh = (path: string): Carried | null => {
  const one = carried.get(path);
  if (one && performance.now() - one.at < FRESH_MS) return one;
  carried.delete(path);
  return null;
};

/** Saves the page open at `path` and keeps its place and its undo for where it opens next. Throws when it could not be saved. */
export async function carryPage(path: string): Promise<PageView | null> {
  const session = pageFor(path);
  if (!session) return null;
  passTyping(session);
  await flushPath(path);
  const one = { view: pageView(session), undo: pageHistory(path)?.carry() ?? null, at: performance.now() };
  carried.set(path, one);
  return one.view;
}

/** Opens the page at `path` next at `view`, wherever it opens. */
export const carryTo = (path: string, view: PageView): void => void carried.set(path, { view, undo: null, at: performance.now() });

/** Where the page at `path` was, in the place it comes from. */
export const carriedView = (path: string): PageView | null => fresh(path)?.view ?? null;

/** The undo of the page at `path`, once. */
export function takeCarriedUndo(path: string): CarriedUndo | null {
  const undo = fresh(path)?.undo ?? null;
  carried.delete(path);
  return undo;
}
