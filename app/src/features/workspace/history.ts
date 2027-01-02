// Back and forward. Every tab has its own steps, and a step can name another
// tab: a page opened in a new tab, a split or the pane to the right starts
// with the page it was opened from, so Back leads there and Forward returns,
// with both tabs still open. Each press uses up one step, so going back
// always ends. Pure.

import { currentTab, HOME, nextId, paneWith, samePlace, withPane, withTab, withTabs, type ClosedTab, type Layout, type Place, type Step, type Tab } from "./layout";

/** The most steps a tab keeps, each way. */
const MAX_HISTORY = 100;
/** The most steps a closed tab keeps, each way. */
const MAX_CLOSED_HISTORY = 20;

/** The place of a step, without the tab it names. */
const placeOf = ({ tab: _tab, ...place }: Step): Place => place;

/** A step to where `tab` is now, for the history of another tab. */
const stepTo = (tab: Tab): Step => ({ ...tab.place, tab: tab.id });

const sameStep = (a: Step | undefined, b: Step) => a !== undefined && samePlace(a, b) && a.tab === b.tab;

/** A way back with one more step; the same step twice in a row is kept once, here and in the way forward. */
const behind = (back: readonly Step[], step: Step): Step[] => (sameStep(back.at(-1), step) ? [...back] : [...back, step].slice(-MAX_HISTORY));

/** A way forward with one more step before the others. */
const ahead = (step: Step, forward: readonly Step[]): Step[] => (sameStep(forward[0], step) ? [...forward] : [step, ...forward].slice(0, MAX_HISTORY));

/** `tab` gone on to `place`, with the way back and nothing ahead. */
export const gone = (tab: Tab, place: Place): Tab => ({ ...tab, place, back: behind(tab.back, tab.place), forward: [] });

/** The history of a new tab for `place`, opened from the tab `from`: that tab's page, or, for the same page in a second tab, the same steps. */
export function openedFrom(from: Tab, place: Place): Pick<Tab, "back" | "forward"> {
  return samePlace(from.place, place) ? { back: from.back, forward: from.forward } : { back: [stepTo(from)], forward: [] };
}

/** `tab` when a page it already shows was opened from the tab `from`: Back leads to that page first (unless it is the same page). */
export const reachedFrom = (tab: Tab, from: Tab): Tab => (samePlace(tab.place, from.place) ? tab : { ...tab, back: behind(tab.back, stepTo(from)) });

/** `tab` when it was picked by hand while `from` was shown: its own steps still come first. */
export const pickedFrom = (tab: Tab, from: Tab): Tab => (samePlace(tab.place, from.place) ? tab : { ...tab, from: stepTo(from) });

/** `tab` at `place`, a page it showed before: wound along its own steps to that page, so what came after is still ahead. */
function woundTo(tab: Tab, place: Place): Tab {
  // A browser tab goes its own way through the web: it is shown as it is.
  if (samePlace(tab.place, place) || (place.view === "web" && tab.place.view === "web")) return tab;
  const own = (step: Step) => !step.tab && samePlace(step, place);
  const before = tab.back.findLastIndex(own);
  if (before >= 0) return { ...tab, place, back: tab.back.slice(0, before), forward: [...tab.back.slice(before + 1), tab.place, ...tab.forward] };
  const after = tab.forward.findIndex(own);
  if (after >= 0) return { ...tab, place, back: [...tab.back, tab.place, ...tab.forward.slice(0, after)], forward: tab.forward.slice(after + 1) };
  return gone(tab, place);
}

/** Leaves the focused tab, as `left`, for the place `step` names: in the tab that showed it when that is still open, wherever
 * it is now, else in this one. `arrive` puts the step leading back to the page left on the tab gone to. */
function follow(layout: Layout, left: Tab, step: Step, arrive: (tab: Tab, leading: Step) => Tab): Layout {
  const pane = step.tab && step.tab !== left.id ? paneWith(layout, step.tab) : undefined;
  if (!pane) {
    const here = arrive({ ...left, place: placeOf(step) }, left.place);
    return withPane(layout, paneWith(layout, left.id)!.id, (p) => withTab(p, left.id, () => here));
  }
  const next = withTabs(layout, (t) => (t.id === left.id ? left : t.id === step.tab ? arrive(woundTo(t, placeOf(step)), stepTo(left)) : t));
  return { ...withPane(next, pane.id, (p) => ({ ...p, active: step.tab! })), focus: pane.id };
}

/** `tab` without the steps at the near ends of its history that lead nowhere: to the page it shows already. They are left when a
 * page between the two went to the trash, or when the other tab a page was open in is closed. */
function tidy(layout: Layout, tab: Tab): Tab {
  const leads = (step: Step) => !samePlace(step, tab.place) || (step.tab !== undefined && step.tab !== tab.id && paneWith(layout, step.tab) !== undefined);
  const next = tab.forward.findIndex(leads);
  return { ...tab, back: tab.back.slice(0, tab.back.findLastIndex(leads) + 1), forward: next < 0 ? [] : tab.forward.slice(next), from: tab.from && leads(tab.from) ? tab.from : undefined };
}

/** One step back from the focused tab: to the page before, or to the tab this one was opened (or picked) from. */
export function goBack(layout: Layout): Layout {
  const here = tidy(layout, currentTab(layout));
  const step = here.back.at(-1) ?? here.from;
  if (!step) return layout;
  const left = here.back.length > 0 ? { ...here, back: here.back.slice(0, -1) } : { ...here, from: undefined };
  return follow(layout, left, step, (tab, leading) => ({
    ...tab,
    forward: ahead(leading, tab.forward),
    // Picked by hand from the tab just left: another press would only go to and fro between the two.
    from: tab.from?.tab === left.id ? undefined : tab.from,
  }));
}

/** One step forward again. */
export function goForward(layout: Layout): Layout {
  const here = tidy(layout, currentTab(layout));
  const [step, ...rest] = here.forward;
  if (!step) return layout;
  return follow(layout, { ...here, forward: rest }, step, (tab, leading) => ({ ...tab, back: behind(tab.back, leading) }));
}

/** Whether Back has somewhere to go from a tab. */
export function canGoBack(layout: Layout, tab: Tab): boolean {
  const { back, from } = tidy(layout, tab);
  return back.length > 0 || from !== undefined;
}

export const canGoForward = (layout: Layout, tab: Tab): boolean => tidy(layout, tab).forward.length > 0;

/** The places that pressing Back (or Forward) again and again goes through, the nearest first, at most `most`. */
export function trail(layout: Layout, step: (layout: Layout) => Layout, most: number): Place[] {
  const places: Place[] = [];
  for (let at = layout, next = step(at); next !== at && places.length < most; at = next, next = step(at)) places.push(currentTab(next).place);
  return places;
}

/** Gives a tab whose history starts at a step that is going away the steps before that one, from the tab it names: Back then goes on past it. */
export function handOn(layout: Layout, going: (step: Step) => boolean): Layout {
  return withTabs(layout, (tab) => {
    const [first] = tab.back;
    const named = first?.tab && going(first) ? paneWith(layout, first.tab)?.tabs.find((t) => t.id === first.tab) : undefined;
    if (!first || !named) return tab;
    const before = woundTo(named, placeOf(first)).back.map((s) => ({ ...s, tab: s.tab ?? named.id }));
    return { ...tab, back: [...before, ...tab.back].slice(-MAX_HISTORY) };
  });
}

/** A tab as it is remembered once closed. */
export const closedTab = ({ id, place, back, forward, pinned }: Tab): ClosedTab => ({ ...place, id, back: back.slice(-MAX_CLOSED_HISTORY), forward: forward.slice(0, MAX_CLOSED_HISTORY), ...(pinned && { pinned }) });

/** A closed tab open again, with its steps; past them, Back leads to `from`, the tab it was reopened from. */
export const reopened = ({ id = nextId("t"), back = [], forward = [], pinned = false, ...place }: ClosedTab, from: Tab): Tab => pickedFrom({ id, place, back, forward, pinned }, from);

/** `tab` without the places `keep` turns down. One that shows such a place steps back along its own steps, or goes home. */
function without(tab: Tab, keep: (place: Place) => boolean): Tab {
  const back = tab.back.filter(keep);
  const next = { ...tab, back, forward: tab.forward.filter(keep), from: tab.from && keep(tab.from) ? tab.from : undefined };
  if (keep(tab.place)) return next;
  const last = back.at(-1);
  // A step in another tab is not taken for the person: this tab goes home, and Back leads there.
  return last && !last.tab ? { ...next, place: placeOf(last), back: back.slice(0, -1) } : { ...next, place: HOME };
}

/** `layout` with every place in it, of the tabs, their steps and the closed ones, as `move` gives it: the same place where it
 * has nothing to change, and the same layout where that is so for all. `moved` hears of each open tab that shows another place. */
export function mapPlaces(layout: Layout, move: <P extends Place>(place: P) => P, moved?: (tab: Tab) => void): Layout {
  let changed = false;
  const at = <P extends Place>(place: P): P => {
    const next = move(place);
    changed ||= next !== place;
    return next;
  };
  const next = {
    ...withTabs(layout, (t) => {
      const place = at(t.place);
      if (place !== t.place) moved?.(t);
      return { ...t, place, back: t.back.map(at), forward: t.forward.map(at), from: t.from && at(t.from) };
    }),
    closed: layout.closed.map((c) => ({ ...at(c), back: c.back?.map(at), forward: c.forward?.map(at) })),
  };
  return changed ? next : layout;
}

/** Follows a note that moved to a new path in every tab, open or closed. */
export const renamePath = (layout: Layout, from: string, to: string): Layout => mapPlaces(layout, (place) => (place.path === from ? { ...place, path: to } : place));

/** Forgets a note that went to the trash: a tab in the background that shows it closes, the one in front of its pane steps back, or
 * goes home, and a tab opened from it goes back to where that page came from. */
export const forgetPath = (layout: Layout, path: string): Layout => forgetPaths(layout, (p) => p === path);

/** `forgetPath` for every path that `gone` picks out, such as all that was in a project. */
export function forgetPaths(layout: Layout, gone: (path: string) => boolean): Layout {
  const keep = (place: Place) => !place.path || !gone(place.path);
  const closing = new Set(layout.panes.flatMap((p) => p.tabs.filter((t) => t.id !== p.active && !keep(t.place)).map((t) => t.id)));
  const next = withTabs(handOn(layout, (step) => !keep(step) || closing.has(step.tab ?? "")), (t) => without(t, keep));
  return {
    ...next,
    panes: next.panes.map((p) => ({ ...p, tabs: p.tabs.filter((t) => !closing.has(t.id)) })),
    closed: layout.closed.filter(keep).map((c) => ({ ...c, back: c.back?.filter(keep), forward: c.forward?.filter(keep) })),
  };
}

/** `layout` without the places `gone` picks out, for a view that is not a view any more. A tab that shows such a place steps
 * back along its own steps; one with nothing before it goes away, and its pane with it when that was all it had. */
export function dropPlaces(layout: Layout, gone: (place: Place) => boolean): Layout {
  const keep = (place: Place) => !gone(place);
  const tabs = layout.panes.flatMap((p) => p.tabs);
  const steps = ({ back = [], forward = [], from }: Partial<Tab>) => [...back, ...forward, ...(from ? [from] : [])];
  if (![...tabs.flatMap((t) => [t.place, ...steps(t)]), ...layout.closed.flatMap((c) => [c, ...steps(c)])].some(gone)) return layout;
  const hadStep = (tab: Tab) => {
    const last = tab.back.filter(keep).at(-1);
    return last !== undefined && !last.tab;
  };
  const empty = new Set(tabs.filter((t) => gone(t.place) && !hadStep(t)).map((t) => t.id));
  const next = {
    ...withTabs(handOn(layout, gone), (t) => without(t, keep)),
    closed: layout.closed.filter(keep).map((c) => ({ ...c, back: c.back?.filter(keep), forward: c.forward?.filter(keep) })),
  };
  const panes = next.panes.flatMap((pane) => {
    const left = pane.tabs.filter((t) => !empty.has(t.id));
    if (left.length === 0) return [];
    const at = pane.tabs.findIndex((t) => t.id === pane.active);
    return [{ ...pane, tabs: left, active: left.some((t) => t.id === pane.active) ? pane.active : left[Math.min(Math.max(at, 0), left.length - 1)]!.id }];
  });
  // Nothing else was open: the one tab is left, at Home.
  if (panes.length === 0) return { ...next, panes: [{ ...next.panes[0]!, tabs: next.panes[0]!.tabs.slice(0, 1), active: next.panes[0]!.tabs[0]!.id }], focus: next.panes[0]!.id };
  return { ...next, panes, focus: panes.some((p) => p.id === next.focus) ? next.focus : panes[0]!.id };
}
