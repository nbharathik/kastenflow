// Where pages were left: how far down, and the caret. Back, Forward, a tab
// shown again and a closed tab that is reopened go on there; a page opened
// anew (by a link, from the sidebar) starts at its top. How far down is also
// kept in this browser's storage, so that the tabs of a window that starts
// again show their pages where they were; the caret is not, as nobody is
// writing then.

import { placeKey } from "../drafts";
import { readSaved } from "../saved";
import type { PageSpot } from "../../../lib/scroll-back";
import type { PageView } from "./open-page";
import type { PageSession } from "./page-session";

/** By tab and page. */
const inTabs = new Map<string, PageView>();
const MOST = 300;

const KEY = "kasten.pagePlaces";
/** The places kept for the next start; the newest are kept. */
const MOST_KEPT = 100;
/** A page is still for this long before its place is written down. */
const STILL_MS = 300;
/** What the last start left, by tab and path, with what was added since. */
let stored: Map<string, PageSpot> | null = null;
let writing: ReturnType<typeof setTimeout> | undefined;

const spotFrom = (value: unknown): PageSpot | null => {
  const { scroll, into } = (value && typeof value === "object" ? value : {}) as Record<string, unknown>;
  if (typeof scroll !== "number" || !(scroll > 0)) return null;
  return typeof into === "number" && into > 0 ? { scroll, into } : { scroll };
};

function places(): Map<string, PageSpot> {
  return (stored ??= new Map(Object.entries(readSaved(KEY) ?? {}).flatMap(([key, value]) => {
    const spot = spotFrom(value);
    return spot ? [[key, spot] as const] : [];
  })));
}

/** Writes down what waits, now. */
export function savePlaces(): void {
  if (writing === undefined) return;
  clearTimeout(writing);
  writing = undefined;
  try {
    localStorage.setItem(KEY, JSON.stringify(Object.fromEntries([...places()].slice(-MOST_KEPT))));
  } catch {
    // Storage is full or off: the pages open at their top next time.
  }
}

function soon(): void {
  clearTimeout(writing);
  writing = setTimeout(savePlaces, STILL_MS);
}

/** Reads the kept places again, as a start of the window does. */
export function forgetWindow(): void {
  savePlaces();
  inTabs.clear();
  stored = null;
}

if (typeof window !== "undefined") window.addEventListener("pagehide", savePlaces);

/** The page at `path` in `tab` is scrolled to `spot`, for the next start of the window. */
export function keepSpot(tab: string | null, path: string, { scroll, into }: PageSpot): void {
  if (tab === null) return;
  const key = `${tab}|${path}`;
  const had = places().get(key);
  if ((had?.scroll ?? 0) === scroll && had?.into === into) return;
  places().delete(key);
  if (scroll > 0) places().set(key, into === undefined ? { scroll } : { scroll, into });
  soon();
}

const keyOf = (tab: string, path: string) => `${tab}|${placeKey(path)}`;

/** The page of `session` is left, or put away with its tab; `tab` is null for a page outside the tabs (a peek, a card). */
export function leave(session: PageSession, tab: string | null, view: PageView): void {
  if (tab === null) return;
  const key = keyOf(tab, session.path);
  inTabs.delete(key);
  inTabs.set(key, view);
  if (inTabs.size > MOST) inTabs.delete(inTabs.keys().next().value!);
}

/** Where the page at `path` was left in `tab`. */
export const leftAt = (tab: string | null, path: string): PageView | null => {
  if (tab === null) return null;
  const view = inTabs.get(keyOf(tab, path));
  if (view) return view;
  const spot = places().get(`${tab}|${path}`);
  return spot ? { ...spot, caret: null } : null;
};

/** The page is opened anew in `tab`: it starts at its top. */
export function startAnew(tab: string, path: string): void {
  inTabs.delete(keyOf(tab, path));
  if (places().delete(`${tab}|${path}`)) soon();
}

/** Follows pages that moved, by path. */
export function followLeft(moves: ReadonlyMap<string, string>): void {
  for (const [key, spot] of [...places()]) {
    const bar = key.indexOf("|");
    const to = moves.get(key.slice(bar + 1));
    if (to === undefined) continue;
    places().delete(key);
    places().set(`${key.slice(0, bar)}|${to}`, spot);
    soon();
  }
  for (const [key, view] of [...inTabs]) {
    const bar = key.indexOf("|");
    const to = moves.get(key.slice(bar + 1));
    if (to === undefined) continue;
    inTabs.delete(key);
    inTabs.set(keyOf(key.slice(0, bar), to), view);
  }
}
