// What the view in a tab adds to its pane's row (TopBar.tsx): where in the
// view you are, its own tabs, and its actions. The row stands above the view
// and outside it, so the view says it here, by tab: a view in a tab that is
// not shown says nothing.

import { useEffect, useLayoutEffect, useMemo, useRef, type ReactNode, type RefObject } from "react";
import { create } from "zustand";

import { useTabId } from "../features/workspace/pane-context";
import type { PaneAction, PaneCrumb } from "../ui/PaneBar";
import type { MenuEntry } from "./menu-types";

export interface PaneBarParts {
  /** The rest of the path after the view's own name, such as the collection open in it. */
  path?: readonly PaneCrumb[];
  /** A quiet number after the view's name. */
  count?: number | string;
  /** The view's own tabs or switches. Kept whole, so keep them few. */
  middle?: ReactNode;
  /** Quiet words before the actions. */
  aside?: ReactNode;
  /** The most important first; more than three is too many. */
  actions?: readonly PaneAction[];
  /** What is always in "more". */
  more?: MenuEntry[];
}

interface PaneBarState {
  of: Record<string, PaneBarParts>;
  /** Tabs whose page has scrolled its title out of sight: the row names it then. */
  titleAway: Record<string, true>;
  setTitleAway(tab: string, away: boolean): void;
}

export const usePaneBars = create<PaneBarState>()((set, get) => ({
  of: {},
  titleAway: {},
  setTitleAway(tab, away) {
    if (Boolean(get().titleAway[tab]) === away) return;
    const { [tab]: _, ...titleAway } = get().titleAway;
    set({ titleAway: away ? { ...titleAway, [tab]: true } : titleAway });
  },
}));

/** Whether two sets of parts look the same. What they do may differ: the row always runs the newest. */
function same(a: PaneBarParts, b: PaneBarParts): boolean {
  const list = (x: readonly object[] = [], y: readonly object[] = []) =>
    x.length === y.length && x.every((part, i) => Object.entries({ ...y[i], ...part }).every(([key, value]) => typeof value === "function" || Object.is(value, (y[i] as Record<string, unknown>)[key])));
  return a.count === b.count && a.middle === b.middle && a.aside === b.aside && a.more === b.more && list(a.path, b.path) && list(a.actions, b.actions);
}

/** Says what this view adds to its pane's row, for as long as it is shown.
 * Returns whether there is such a row: a view on its own (in a peek or a
 * test) draws these parts itself. Keep `middle` and `aside` (`useMemo`) in a
 * view that draws often. */
export function usePaneBar(parts: PaneBarParts): boolean {
  const tab = useTabId();
  const latest = useRef(parts);
  const said = useRef<PaneBarParts | null>(null);
  const holder = useMemo(() => ({}), []);

  useLayoutEffect(() => {
    latest.current = parts;
    if (!tab || (said.current && same(said.current, parts) && usePaneBars.getState().of[tab])) return;
    said.current = parts;
    // The row runs what the view says at the time of the press.
    const actions = parts.actions?.map((action) => ({ ...action, onSelect: () => latest.current.actions?.find((a) => a.id === action.id)?.onSelect() }));
    holders.set(tab, holder);
    usePaneBars.setState((s) => ({ of: { ...s.of, [tab]: { ...parts, actions } } }));
  });
  useLayoutEffect(
    () => () => {
      said.current = null;
      if (!tab || holders.get(tab) !== holder) return;
      holders.delete(tab);
      usePaneBars.setState((s) => {
        const { [tab]: _, ...of } = s.of;
        return { of };
      });
    },
    [tab, holder],
  );
  return tab !== null;
}

/** Tells the row when the page's title (`ref`) has scrolled out above, so that it names the page. */
export function useTitleInSight(ref: RefObject<HTMLElement | null>): void {
  const tab = useTabId();
  useEffect(() => {
    const el = ref.current;
    const root = el?.closest("[data-scroll-root]");
    if (!tab || !el || !root || typeof IntersectionObserver !== "function") return;
    const say = usePaneBars.getState().setTitleAway;
    const watch = new IntersectionObserver(([last]) => last && say(tab, !last.isIntersecting && last.boundingClientRect.top < (last.rootBounds?.top ?? 0)), { root });
    watch.observe(el);
    return () => {
      watch.disconnect();
      say(tab, false);
    };
  }, [ref, tab]);
}

/** Which view last spoke for a tab: one that leaves takes away only its own words. */
const holders = new Map<string, object>();
