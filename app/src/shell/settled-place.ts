// What a pane shows while the next page is on its way: the one before it, as
// it was, until the new one can be drawn whole. Its tab, its path and its row
// in the sidebar say at once that the press was heard. A page that takes
// longer than a moment gives way to its placeholder.

import { useEffect, useReducer, useRef } from "react";

import { editorSoon } from "../features/pages/editor/ready";
import { placeKey } from "../features/workspace/drafts";
import { readAhead, takeAhead } from "../features/workspace/page/ahead";
import { loadNotePage, notePageLoaded } from "../features/workspace/page/LazyNotePage";
import { pageFor } from "../features/workspace/page/open-page";
import { useWorkspace } from "../features/workspace/store";
import type { Place, Tab } from "../features/workspace/tabs";
import { codeOf } from "./lazy-views";
import { usedView } from "./used-views";

/** How long the last view stays at most. */
export const HOLD_MS = 200;

/** Null when `place` can be drawn at once, else what settles when it can. */
export function placeSoon(place: Place): Promise<unknown> | null {
  const { view, path } = place;
  const { client } = useWorkspace.getState();
  if (view !== "page") {
    const code = codeOf(place);
    return code && !code.ready() ? code.load() : null;
  }
  if (!path || !client) return null;
  // Open already: a tab that was kept ready, or a page that was renamed or saved for the first time.
  if (pageFor(path)) return null;
  const soon = notePageLoaded() ? editorSoon() : loadNotePage().then(editorSoon);
  const read = takeAhead(client, path) ? null : readAhead(client, path);
  return soon || read ? Promise.all([soon, read]) : null;
}

const keyOf = (tab: Tab) => `${tab.id}|${tab.place.view}|${placeKey(tab.place.path ?? "")}`;

/** The tab to draw in a pane whose tab is `wanted`: it, or the last one until it is ready. `tabs` are the pane's. */
export function useSettled(wanted: Tab, tabs: readonly Tab[], soonOf: (place: Place) => Promise<unknown> | null = placeSoon): Tab {
  const shown = useRef(wanted);
  /** The one that has been waited for. */
  const due = useRef<string | null>(null);
  const [, redraw] = useReducer((n: number) => n + 1, 0);
  const key = keyOf(wanted);
  const last = shown.current;
  // Asked in the drawing that hears of the press, so that a page that is ready comes in the same frame.
  const soon = useRef<{ key: string; settles: Promise<unknown> | null } | null>(null);
  const same = keyOf(last) === key;
  if (!same && soon.current?.key !== key) soon.current = { key, settles: soonOf(wanted.place) };
  const held = tabs.find((tab) => tab.id === last.id);
  const now = same || !held || due.current === key || !soon.current?.settles;
  if (now) {
    shown.current = wanted;
    soon.current = null;
    due.current = null;
  }
  const { view } = wanted.place;
  useEffect(() => {
    usedView(view);
  }, [view]);
  const waits = now ? null : (soon.current?.settles ?? null);
  useEffect(() => {
    if (!waits) return;
    let here = true;
    const come = () => {
      if (!here) return;
      here = false;
      due.current = key;
      redraw();
    };
    // One that cannot be read must take the last one's place too: it says why.
    waits.then(come, come);
    const timer = setTimeout(come, HOLD_MS);
    return () => {
      here = false;
      clearTimeout(timer);
    };
  }, [waits, key]);
  // The last one's own place, whatever its tab goes to.
  return now ? wanted : last;
}
