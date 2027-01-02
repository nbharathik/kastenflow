// Earlier tabs: what was open before a pane was closed, before the window
// was started afresh, or on an earlier day. Kept for a week with the vault's
// own window record, and opened again from "Tab sets".

import type { NoteMeta } from "../../lib/vault/types";
import { isoDay } from "../../lib/dates";
import { setOf, setOfWindow } from "./gather-tabs";
import { readSets, type TabSet } from "./tab-sets";
import type { Layout, Pane } from "./layout";
import { keep, kept } from "./vault-window";

const WEEK = 7 * 86_400_000;
const MOST = 12;

export interface Earlier {
  /** When it was put aside, in milliseconds. */
  when: number;
  set: TabSet;
}

const keyOf = ({ tabs, layout }: TabSet) => JSON.stringify([tabs.map((t) => [t.place.view, t.place.path, t.place.url]), layout?.panes.map((p) => p.tabs)]);

/** `list` with `set` in front: the same tabs once, a week old at most, and never many. */
export function withEarlier(list: readonly Earlier[], set: TabSet, now: number): Earlier[] {
  const key = keyOf(set);
  return [{ when: now, set }, ...list.filter((e) => keyOf(e.set) !== key)].filter((e) => now - e.when < WEEK).slice(0, MOST);
}

/** What was put aside for the open vault in the last seven days, newest first. */
export function earlierTabs(now = Date.now()): Earlier[] {
  const saved = kept()?.earlier;
  if (!Array.isArray(saved)) return [];
  return saved.flatMap((item: { when?: unknown; set?: unknown } | null) => {
    const set = readSets([item?.set])[0];
    return set && typeof item?.when === "number" && now - item.when < WEEK ? [{ when: item.when, set }] : [];
  });
}

const putAside = (set: TabSet | null) => {
  const now = Date.now();
  if (set) keep({ earlier: withEarlier(earlierTabs(now), set, now) });
};

/** Puts a pane's tabs aside as it closes. */
export const keepPane = (pane: Pane | undefined, notes: readonly NoteMeta[]): void => putAside(pane ? setOf(pane, "Earlier", notes) : null);

/** Puts every pane's tabs aside. How wide the sidebar was is not part of it. */
export function keepWindow(layout: Layout, notes: readonly NoteMeta[]): void {
  if (layout.panes.length === 1) return keepPane(layout.panes[0], notes);
  const set = setOfWindow(layout, "Earlier", notes, { sidebarOpen: true, sidebarWidth: 240 });
  putAside(set && { ...set, layout: { panes: set.layout!.panes } });
}

/** The day of the last look, so that a change of tabs costs no reading. */
let looked = "";

/** On the first look at a new day, puts aside what was open on the last one. `opening`: a vault's window has just been read. */
export function keepYesterday(layout: Layout, notes: readonly NoteMeta[], opening = false): void {
  const today = isoDay(new Date());
  if (looked === today && !opening) return;
  looked = today;
  const day = kept()?.day;
  if (day === today) return;
  if (typeof day === "string") keepWindow(layout, notes);
  keep({ day: today });
}
