// The store's tabs, panes and side stack: actions over `tabs.ts`, the
// layout kept for each vault (`vault-window.ts`), so that it reopens as it
// was left.

import type { NoteMeta } from "../../lib/vault/types";
import { followOnBoards, moveKey } from "../boards/canvas/state/registry";
import { stopLooking } from "../history/look-state";
import { usePeek } from "../peek/store";
import { followDrafts } from "./drafts";
import { keepPane, keepYesterday } from "./earlier";
import { settleStats } from "./note-stats";
import { atHome, isHomePlace, withOwnHome } from "./home-page";
import { openKind, opensBesideStack } from "./open-kind";
import { followLeft, startAnew } from "./page/left-at";
import { followTyped } from "./page/typed-spots";
import { followPins } from "../home/home-pins";
import { followChoice } from "../home/recent-choice";
import { followOpened } from "./opened-at";
import { followWorked } from "./worked";
import { forgetPlaceState, placeIn } from "./place-state";
import { usePrefs } from "./prefs";
import { moveTabTo, splitOff } from "./tab-moves";
import * as tabs from "./tabs";
import type { Layout, Place } from "./tabs";
import { names, type Saved } from "./saved";
import { keep } from "./vault-window";
import { rowsWent } from "./went";

/** How to open something: in the current tab (`here`: a plain click, which
 * follows the page's own "Always open in"; `full`: asked for), a new tab, a new pane
 * (`split`), the pane to the right of this one (`right`), the side stack
 * (Heptabase's card column), or a peek over the view: `peek` as Settings
 * chooses, `peek-side` and `peek-center` as asked (Notion's peeks). */
export type OpenHow = "here" | "full" | "tab" | "split" | "right" | "stack" | "peek" | "peek-side" | "peek-center";

const HOWS: readonly OpenHow[] = ["here", "full", "tab", "split", "right", "stack", "peek", "peek-side", "peek-center"];

/** `how` when it is a way to open, else `here`: for the editor's own link
 * kinds (`LinkHow`) and the `opens` key of a page, which share these names. */
export const howFromName = (how: string | null | undefined): OpenHow => (HOWS.includes(how as OpenHow) ? (how as OpenHow) : "here");

type ClickKeys = { ctrlKey?: boolean; metaKey?: boolean; shiftKey?: boolean; altKey?: boolean; button?: number; key?: string };

/** The way a click asks to open: Ctrl or Cmd for a tab, Ctrl or Cmd with Alt
 * for the pane to the right, Shift for the stack, Alt for a split pane; the
 * middle button for a tab. */
export function howFrom(event: ClickKeys): OpenHow {
  if (event.button === 1) return "tab";
  if ((event.ctrlKey || event.metaKey) && event.altKey) return "right";
  if (event.ctrlKey || event.metaKey) return "tab";
  if (event.shiftKey) return "stack";
  if (event.altKey) return "split";
  return "here";
}

/** As `howFrom`, for a page picked in a view of many (a calendar, a
 * table, a board of cards): a plain click opens it as Settings say for views,
 * and beside the view while a page is open there. Enter then opens in full:
 * the arrows and Space have shown the page beside already. */
export function howFromView(event: ClickKeys): OpenHow {
  const how = howFrom(event);
  if (how !== "here") return how;
  return event.key === "Enter" && usePeek.getState().peek ? "full" : "peek";
}

export interface LayoutState {
  layout: Layout;
  /** The focused tab's place and its way back and forward. */
  place: Place;
  back: Place[];
  forward: Place[];
  /** Notes open in the side stack, top first. */
  stack: string[];
  stackOpen: boolean;
  /** Goes to where the focused tab came from, `steps` places back (one by default); `goForward` returns. */
  goBack(steps?: number): void;
  goForward(steps?: number): void;
  openTab(place: Place): void;
  /** Opens many places as tabs at once; `pinned` ones pinned. */
  openTabs(places: readonly Place[], pinned?: readonly Place[]): void;
  closeTab(paneId?: string, tabId?: string): void;
  /** Closes the unpinned tabs to the right of one. */
  closeRight(paneId: string, tabId: string): void;
  reopenTab(): void;
  selectTab(paneId: string, tabId: string): void;
  focusPane(paneId: string): void;
  splitRight(place?: Place): void;
  /** Opens a place in the pane to the right (Settings says whether it
   * replaces that pane's tab or adds one), or splits when there is none. */
  openRight(place: Place): void;
  closePane(paneId: string): void;
  /** Panes' shares of the width, by pane id. */
  resizePanes(sizes: Readonly<Record<string, number>>): void;
  cycleTab(step: 1 | -1): void;
  togglePin(paneId: string, tabId: string): void;
  /** Moves a tab to `index` in the pane `toPane` (its own, or another one, where it is then shown). */
  moveTab(paneId: string, tabId: string, toPane: string, index: number): void;
  /** Moves a tab out to a new pane, to the right of the pane `beside`. */
  splitTab(paneId: string, tabId: string, beside: string): void;
  /** A browser tab went to an address: its place keeps it, with no step in its way back. */
  setWebUrl(tabId: string, url: string): void;
  /** A search tab looks for something else: its place keeps it, with no step in its way back. */
  setSearchQuery(tabId: string, query: string): void;
  /** A tab's place is known better now (a terminal that was started in it), with no step in its way back. Steps and tabs that lead to the one before follow, unless it is `alone`. */
  settlePlace(tabId: string, place: Place, alone?: boolean): void;
  openInStack(path: string): void;
  /** Puts pages on the side stack in the given order, first on top. */
  stackAll(paths: readonly string[]): void;
  /** Tabs, stack cards and the peek follow notes that moved, by path. */
  followMoves(moves: ReadonlyMap<string, string>): void;
  closeInStack(path: string): void;
  moveInStack(path: string, step: -1 | 1): void;
  toggleStack(open?: boolean): void;
  clearStack(): void;
}

/** Pages the side stack holds; opening more drops the oldest. */
export const MAX_STACK = 12;

/** Settings was a view in a tab before it became a window of its own. */
const wasSettings = (place: Place): boolean => (place.view as string) === "settings";

/** The tabs and the side stack in what was kept; a missing or broken layout starts afresh. */
export function readLayout(kept: Saved): { layout: Layout; stack: string[]; stackOpen: boolean } {
  const layout = kept.layout as Layout | null | undefined;
  try {
    if (layout?.panes?.length && layout.panes.every((p) => p.tabs.length > 0)) return { layout: tabs.dropPlaces(layout, wasSettings), stack: names(kept.stack), stackOpen: Boolean(kept.stackOpen) };
  } catch {
    // Panes that are none: afresh.
  }
  return { layout: tabs.initialLayout(), stack: [], stackOpen: false };
}

/** The fields derived from a layout, to set with it. */
export function derive(layout: Layout): Pick<LayoutState, "layout" | "place" | "back" | "forward"> {
  const tab = tabs.currentTab(layout);
  return { layout, place: tab.place, back: tab.back, forward: tab.forward };
}

type Set = (partial: Partial<LayoutState> | ((s: LayoutState) => Partial<LayoutState>)) => void;
type Get = () => LayoutState & { notes: readonly NoteMeta[]; recentVisit(place: Place): void };

/** The layout actions, for the workspace store. */
export function layoutSlice(set: Set, get: Get) {
  /** `place`, or the person's own page where it says Home and there is one. */
  const at = (place: Place) => atHome(get().notes, place);
  const apply = (layout: Layout) => {
    // A tab that has nothing left to show goes Home.
    const next = withOwnHome(layout, get().notes);
    // Going to another place, tab or pane: what a save just counted reaches the lists now, not up to 2 s after.
    settleStats();
    keepYesterday(get().layout, get().notes);
    set(derive(next));
    const { stack, stackOpen } = get();
    keep({ layout: next, stack, stackOpen });
  };
  /** Shows a layout in which `place` was opened: a tab that went on to it starts it afresh (a page at its top), also when it showed it before. A tab that shows it already is shown as it was left. */
  const opened = (next: Layout, place: Place) => {
    const { id } = tabs.currentTab(next);
    const was = get().layout.panes.flatMap((p) => p.tabs).find((t) => t.id === id);
    // Opened again while it shows an earlier version, a page is as it is now.
    stopLooking(id);
    if (was && !tabs.samePlace(was.place, place)) {
      forgetPlaceState(placeIn(id, place));
      if (place.path) startAnew(id, place.path);
    }
    apply(next);
    get().recentVisit(place);
  };
  const stackChange = (stack: string[], stackOpen: boolean) => {
    set({ stack, stackOpen });
    keep({ layout: get().layout, stack, stackOpen });
  };
  /** Goes `steps` along a tab's history. */
  const step = (way: (layout: Layout) => Layout, steps = 1) => {
    let next = get().layout;
    for (let i = 0; i < steps; i++) next = way(next);
    apply(next);
  };
  return {
    apply,
    opened,
    actions: {
      goBack(steps?: number) {
        step(tabs.goBack, steps);
      },
      goForward(steps?: number) {
        step(tabs.goForward, steps);
      },
      openTab(asked: Place) {
        const place = at(asked);
        opened(tabs.openTab(get().layout, place), place);
      },
      openTabs(places: readonly Place[], pinned: readonly Place[] = []) {
        apply(tabs.openTabs(get().layout, places.map(at), pinned.map(at)));
      },
      closeRight(paneId: string, tabId: string) {
        apply(tabs.closeRight(get().layout, paneId, tabId));
      },
      closeTab(paneId?: string, tabId?: string) {
        const { layout, notes } = get();
        const pane = paneId ? (layout.panes.find((p) => p.id === paneId) ?? tabs.focusedPane(layout)) : tabs.focusedPane(layout);
        // The only tab, at the person's own Home: it would only come back as Home.
        if (layout.panes.length === 1 && pane.tabs.length === 1 && isHomePlace(notes, pane.tabs[0]!.place)) return;
        apply(tabs.closeTab(layout, pane.id, tabId ?? pane.active));
      },
      reopenTab() {
        apply(tabs.reopenTab(get().layout));
      },
      selectTab(paneId: string, tabId: string) {
        apply(tabs.selectTab(get().layout, paneId, tabId));
      },
      focusPane(paneId: string) {
        if (get().layout.focus !== paneId) apply(tabs.focusPane(get().layout, paneId));
      },
      resizePanes(sizes: Readonly<Record<string, number>>) {
        apply(tabs.resizePanes(get().layout, sizes));
      },
      splitRight(place?: Place) {
        const target = at(place ?? get().place);
        opened(tabs.split(get().layout, target), target);
      },
      openRight(asked: Place) {
        const place = at(asked);
        opened(tabs.openRight(get().layout, place, usePrefs.getState().rightReplaces), place);
      },
      closePane(paneId: string) {
        const { layout, notes } = get();
        keepPane(layout.panes.length > 1 ? layout.panes.find((p) => p.id === paneId) : undefined, notes);
        apply(tabs.closePane(layout, paneId));
      },
      cycleTab(step: 1 | -1) {
        apply(tabs.cycleTab(get().layout, step));
      },
      togglePin(paneId: string, tabId: string) {
        apply(tabs.togglePin(get().layout, paneId, tabId));
      },
      setWebUrl(tabId: string, url: string) {
        const next = tabs.setWebUrl(get().layout, tabId, url);
        if (next !== get().layout) apply(next);
      },
      setSearchQuery(tabId: string, query: string) {
        const next = tabs.setSearchQuery(get().layout, tabId, query);
        if (next !== get().layout) apply(next);
      },
      settlePlace(tabId: string, place: Place, alone = false) {
        const next = tabs.settlePlace(get().layout, tabId, place, alone);
        if (next !== get().layout) apply(next);
      },
      moveTab(paneId: string, tabId: string, toPane: string, index: number) {
        apply(moveTabTo(get().layout, paneId, tabId, toPane, index));
      },
      splitTab(paneId: string, tabId: string, beside: string) {
        apply(splitOff(get().layout, paneId, tabId, beside));
      },
      openInStack(path: string) {
        // The stack holds pages; a board opens beside the current pane instead.
        if (opensBesideStack(path)) return get().splitRight({ view: openKind(path), path });
        const stack = [path, ...get().stack.filter((p) => p !== path)].slice(0, MAX_STACK);
        stackChange(stack, true);
        get().recentVisit({ view: "page", path });
      },
      stackAll(paths: readonly string[]) {
        const pages = paths.filter((p) => !opensBesideStack(p));
        if (pages.length === 0) return;
        stackChange([...new Set([...pages, ...get().stack])].slice(0, MAX_STACK), true);
      },
      closeInStack(path: string) {
        const stack = get().stack.filter((p) => p !== path);
        stackChange(stack, stack.length > 0 && get().stackOpen);
      },
      moveInStack(path: string, step: -1 | 1) {
        const stack = [...get().stack];
        const at = stack.indexOf(path);
        const to = at + step;
        if (at < 0 || to < 0 || to >= stack.length) return;
        [stack[at], stack[to]] = [stack[to]!, stack[at]!];
        stackChange(stack, get().stackOpen);
      },
      toggleStack(open?: boolean) {
        stackChange(get().stack, open ?? !get().stackOpen);
      },
      clearStack() {
        stackChange([], false);
      },
      /** Tabs, stack cards and the peek follow notes that moved, by path. */
      followMoves(moves: ReadonlyMap<string, string>) {
        let layout = get().layout;
        for (const [from, to] of moves) {
          layout = tabs.renamePath(layout, from, to);
          moveKey(from, to);
        }
        followDrafts(moves);
        followOnBoards(moves);
        if (layout !== get().layout) apply(layout);
        followLeft(moves);
        rowsWent(moves);
        followTyped(moves);
        followWorked(moves);
        followPins(moves);
        followChoice(moves);
        followOpened(moves);
        const stack = get().stack.map((p) => moves.get(p) ?? p);
        if (stack.some((p, i) => p !== get().stack[i])) stackChange(stack, get().stackOpen);
        usePeek.getState().follow(moves);
        // Chats tied to a moved page, deck or diagram follow it (loaded on demand).
        void import("../chat/binding/moves").then((m) => m.rebindChats(moves), () => {});
        // So does a comment being written about a page.
        void import("../pages/comments/comment-drafts").then((m) => m.moveCommentDrafts(moves), () => {});
      },
    },
  };
}
