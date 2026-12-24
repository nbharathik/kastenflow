// Where pages were left: how far down, and the caret. Back, Forward, a tab
// shown again and a closed tab that is reopened go on there; a page opened
// anew (by a link, from the sidebar) starts at its top. In this window's
// memory only.

import { placeKey } from "../drafts";
import type { PageView } from "./open-page";
import type { PageSession } from "./page-session";

/** By tab and page. */
const inTabs = new Map<string, PageView>();
const MOST = 300;
/** By session, for a page that is only put away with its tab and comes back in it. */
const ofSessions = new WeakMap<PageSession, PageView>();

const keyOf = (tab: string, path: string) => `${tab}|${placeKey(path)}`;

/** The page of `session` is left, or put away with its tab; `tab` is null for a page outside the tabs (a peek, a card). */
export function leave(session: PageSession, tab: string | null, view: PageView): void {
  ofSessions.set(session, view);
  if (tab === null) return;
  const key = keyOf(tab, session.path);
  inTabs.delete(key);
  inTabs.set(key, view);
  if (inTabs.size > MOST) inTabs.delete(inTabs.keys().next().value!);
}

/** Where the page at `path` was left in `tab`. */
export const leftAt = (tab: string | null, path: string): PageView | null => (tab === null ? null : (inTabs.get(keyOf(tab, path)) ?? null));

/** Where the page of a session that was put away was left. */
export const leftIn = (session: PageSession): PageView | null => ofSessions.get(session) ?? null;

/** The page is opened anew in `tab`: it starts at its top. */
export const startAnew = (tab: string, path: string): void => void inTabs.delete(keyOf(tab, path));

/** Follows pages that moved, by path. */
export function followLeft(moves: ReadonlyMap<string, string>): void {
  for (const [key, view] of [...inTabs]) {
    const bar = key.indexOf("|");
    const to = moves.get(key.slice(bar + 1));
    if (to === undefined) continue;
    inTabs.delete(key);
    inTabs.set(keyOf(key.slice(0, bar), to), view);
  }
}
