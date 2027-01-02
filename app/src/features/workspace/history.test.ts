// Back and Forward across tabs and panes: a page remembers where it was
// opened from, whatever way it was opened.

import { describe, expect, it } from "vitest";

import { mapPlaces } from "./history";
import { closePane, closeTab, currentTab, dropPlaces, focusedPane, forgetPath, goBack, goForward, HOME, initialLayout, navigate, openRight, openTab, openTabs, renamePath, reopenTab, selectTab, split, togglePin, type Layout, type Place } from "./tabs";

const page = (path: string): Place => ({ view: "page", path });
const shown = (layout: Layout) => currentTab(layout).place.path ?? currentTab(layout).place.view;
/** Every tab, pane by pane, as the page it shows. */
const open = (layout: Layout) => layout.panes.map((p) => p.tabs.map((t) => t.place.path ?? t.place.view));
const times = (count: number, step: (l: Layout) => Layout, layout: Layout) => Array.from({ length: count }).reduce<Layout>((l) => step(l), layout);
/** Every page Back goes through until it has nowhere left to go. */
function allTheWay(layout: Layout, step = goBack): string[] {
  const seen: string[] = [];
  for (let at = layout, next = step(at); next !== at && seen.length < 500; at = next, next = step(at)) seen.push(shown(next));
  return seen;
}

/** One tab that went from Home to the project. */
const project = () => navigate(initialLayout(), page("project.md"));

describe("Back from a page that was opened elsewhere", () => {
  it.each([
    ["in a new tab", (l: Layout, p: Place) => openTab(l, p)],
    ["in a split", (l: Layout, p: Place) => split(l, p)],
    ["to the right, as a new pane", (l: Layout, p: Place) => openRight(l, p, false)],
    ["to the right, as a new tab beside another", (l: Layout, p: Place) => openRight({ ...openRight(l, page("other.md"), false), focus: l.focus }, p, false)],
    ["as the first of many tabs", (l: Layout, p: Place) => openTabs(l, [p, page("more.md")])],
  ])("%s goes to the page it came from, and Forward returns", (_how, opened) => {
    const start = project();
    const l = opened(start, page("sub.md"));
    expect(shown(l)).toBe("sub.md");
    const back = goBack(l);
    expect(shown(back)).toBe("project.md");
    expect(currentTab(back).id).toBe(currentTab(start).id);
    // The new tab stays open, and the tab gone back to keeps its own way back.
    expect(open(back)).toEqual(open(l));
    expect(shown(goBack(back))).toBe("home");
    const again = goForward(back);
    expect(shown(again)).toBe("sub.md");
    expect(currentTab(again).id).toBe(currentTab(l).id);
    expect(shown(goBack(again))).toBe("project.md");
  });

  it("goes to where the person was when the page was open already and its tab was shown", () => {
    let l = openTab(project(), page("sub.md"));
    l = navigate(l, page("deep.md"));
    l = navigate(l, page("sub.md"));
    const sub = currentTab(l).id;
    l = selectTab(l, l.focus, focusedPane(l).tabs[0]!.id);
    l = openTab(l, page("sub.md"));
    expect(currentTab(l).id).toBe(sub);
    // First back to the page with the link, though the tab has steps of its own.
    expect(shown(goBack(l))).toBe("project.md");
    expect(currentTab(goForward(goBack(l))).id).toBe(sub);
  });

  it("goes to the tab shown before when a tab was picked by hand and has no steps of its own", () => {
    let l = openTabs(project(), [page("a.md"), page("b.md")]);
    const [first, , b] = focusedPane(l).tabs;
    l = selectTab(l, l.focus, first!.id);
    l = selectTab(l, l.focus, b!.id);
    expect(shown(goBack(l))).toBe("project.md");
    expect(shown(goForward(goBack(l)))).toBe("b.md");
    // Its own steps come first: picking a tab is not a step in them.
    const moved = navigate(l, page("c.md"));
    expect(allTheWay(moved).slice(0, 2)).toEqual(["b.md", "project.md"]);
  });

  it("winds the tab it came from back to that page when it has moved on", () => {
    let l = openTab(project(), page("sub.md"));
    const [first, sub] = focusedPane(l).tabs;
    l = navigate(selectTab(l, l.focus, first!.id), page("later.md"));
    l = goBack(selectTab(l, l.focus, sub!.id));
    expect(currentTab(l).id).toBe(first!.id);
    expect(allTheWay(l)).toEqual(["home"]);
    // What came after it in that tab is still ahead, behind the page just left.
    expect(shown(goForward(l))).toBe("sub.md");
    expect(currentTab(l).forward.map((s) => s.path)).toEqual(["sub.md", "later.md"]);
  });

  it("carries the steps over when the same page is split off", () => {
    const l = split(project(), page("project.md"));
    expect(open(goBack(l))).toEqual([["project.md"], ["home"]]);
  });
});

describe("Back through several tabs", () => {
  /** Project, sub-page and a page below it, each opened in a new tab. */
  const chain = () => openTab(openTab(project(), page("sub.md")), page("deep.md"));

  it("follows a chain of three tabs to its start and returns to its end", () => {
    const l = chain();
    expect(allTheWay(l)).toEqual(["sub.md", "project.md", "home"]);
    const start = times(3, goBack, l);
    expect(allTheWay(start, goForward)).toEqual(["project.md", "sub.md", "deep.md"]);
    expect(open(start)).toEqual([["home", "sub.md", "deep.md"]]);
  });

  it("opens the page in this tab when the tab it came from is closed, and goes on past it", () => {
    let l = chain();
    const [, sub, deep] = focusedPane(l).tabs;
    l = closeTab(l, l.focus, sub!.id);
    expect(open(l)).toEqual([["project.md", "deep.md"]]);
    l = goBack(l);
    expect(currentTab(l)).toMatchObject({ id: deep!.id, place: page("sub.md") });
    expect(shown(goForward(l))).toBe("deep.md");
    expect(allTheWay(l)).toEqual(["project.md", "home"]);
  });

  it("does the same when the whole pane is closed", () => {
    let l = split(project(), page("sub.md"));
    l = navigate(l, page("sub2.md"));
    const middle = l.focus;
    l = split(l, page("deep.md"));
    l = closePane(l, middle);
    expect(allTheWay(l)).toEqual(["sub2.md", "sub.md", "project.md", "home"]);
  });

  it("follows a page to its new name", () => {
    const l = renamePath(renamePath(chain(), "sub.md", "renamed.md"), "project.md", "plan.md");
    expect(allTheWay(l)).toEqual(["renamed.md", "plan.md", "home"]);
  });

  it("goes past a page that is in the trash, to where that page came from", () => {
    const l = forgetPath(chain(), "sub.md");
    expect(allTheWay(l)).toEqual(["project.md", "home"]);
    // The tab that showed it, in the background, is closed.
    expect(open(l).flat()).not.toContain("home");
    expect(focusedPane(l).tabs).toHaveLength(focusedPane(chain()).tabs.length - 1);
  });

  it("closes the background tabs of pages that go to the trash, and keeps the one in front of each pane", () => {
    let l = openTabs(initialLayout(), [page("a.md"), page("b.md"), page("c.md")], [page("b.md")]);
    l = split(selectTab(l, l.focus, focusedPane(l).tabs.find((t) => t.place.path === "c.md")!.id), page("d.md"));
    const all = ["a.md", "b.md", "c.md", "d.md"].reduce(forgetPath, l);
    expect(open(all)).toEqual([["home", "home"], ["home"]]);
    expect(all.panes[0]!.active).toBe(l.panes[0]!.active);
    expect(open(forgetPath(forgetPath(l, "a.md"), "b.md"))).toEqual([["home", "c.md"], ["d.md"]]);
  });

  it("ends: two tabs picked in turn do not send Back to and fro", () => {
    let l = openTab(project(), page("a.md"));
    const [one, two] = focusedPane(l).tabs;
    for (let i = 0; i < 20; i++) l = selectTab(selectTab(l, l.focus, one!.id), l.focus, two!.id);
    expect(allTheWay(l)).toEqual(["project.md", "home"]);
    // And the same page asked for again and again from the other tab.
    for (let i = 0; i < 20; i++) l = openTab(selectTab(l, l.focus, one!.id), page("a.md"));
    expect(allTheWay(l)).toEqual(["project.md", "home"]);
  });
});

describe("What Back keeps", () => {
  it("has no page twice in a row once a page between them is in the trash", () => {
    let l = [page("a.md"), page("b.md"), page("a.md"), page("c.md")].reduce((at, p) => navigate(at, p), initialLayout());
    expect(allTheWay(forgetPath(l, "b.md"))).toEqual(["a.md", "home"]);
    // Nor the page shown itself, before or after it.
    l = goBack(l);
    expect(allTheWay(forgetPath(l, "b.md"))).toEqual(["home"]);
    l = goBack(goBack(l));
    expect(allTheWay(forgetPath(l, "b.md"), goForward)).toEqual(["c.md"]);
  });

  it("gives a closed tab its steps back when it is reopened", () => {
    let l = openTab(project(), page("sub.md"));
    l = navigate(l, page("deep.md"));
    const closed = currentTab(l);
    l = reopenTab(closeTab(l, l.focus, closed.id));
    expect(shown(l)).toBe("deep.md");
    expect(allTheWay(l)).toEqual(["sub.md", "project.md", "home"]);
    // Steps ahead come back too, and follow a page that was renamed while the tab was closed.
    l = goBack(l);
    l = reopenTab(renamePath(closeTab(l, l.focus, closed.id), "deep.md", "renamed.md"));
    expect(shown(goForward(l))).toBe("renamed.md");
  });

  it("is limited, however far a person goes", () => {
    let l = openTab(project(), page("start.md"));
    for (let i = 0; i < 150; i++) l = navigate(l, page(`${i}.md`));
    expect(currentTab(l).back).toHaveLength(100);
    expect(currentTab(l).back.at(-1)).toEqual(page("148.md"));
  });

  it("brings the tabs of a closed pane back one by one, the one that was shown first, each with its steps and its pin", () => {
    let l = navigate(split(project(), page("sub.md")), page("sub2.md"));
    const right = l.focus;
    l = openTab(openTab(l, { view: "calendar" }), page("last.md"));
    const [sub, calendar] = l.panes[1]!.tabs;
    l = selectTab(togglePin(l, right, calendar!.id), right, sub!.id);
    l = closePane(l, right);
    expect(open(l)).toEqual([["project.md"]]);
    l = reopenTab(l);
    expect(shown(l)).toBe("sub2.md");
    expect(currentTab(l).back.map((s) => s.path)).toEqual(["project.md", "sub.md"]);
    l = reopenTab(reopenTab(l));
    expect(open(l)).toEqual([["calendar", "project.md", "sub2.md", "last.md"]]);
    expect(focusedPane(l).tabs[0]!.pinned).toBe(true);
    expect(reopenTab(l)).toBe(l);
  });

  it("pins the tab a pinned one comes back to, when its page is open there already", () => {
    let l = openTab(split(initialLayout(), page("a.md")), page("b.md"));
    const pane = focusedPane(l);
    l = closePane(togglePin(l, pane.id, pane.active), pane.id);
    l = reopenTab(openTab(l, page("b.md")));
    expect(focusedPane(l).tabs.map((t) => [t.place.path ?? t.place.view, t.pinned])).toEqual([["b.md", true], ["home", false]]);
  });

  it("reads a layout saved by an earlier version: steps in one tab, closed tabs as places", () => {
    const saved = JSON.parse(
      JSON.stringify({
        panes: [{ id: "p1", active: "t2", tabs: [
          { id: "t1", place: page("a.md"), back: [HOME], forward: [], pinned: true },
          { id: "t2", place: page("b.md"), back: [], forward: [page("c.md")], pinned: false },
        ] }],
        focus: "p1",
        closed: [page("old.md")],
      }),
    ) as Layout;
    expect(goBack(saved)).toBe(saved);
    expect(shown(goForward(saved))).toBe("c.md");
    expect(shown(goBack(reopenTab(saved)))).toBe("b.md");
    expect(shown(goBack(selectTab(saved, "p1", "t1")))).toBe("home");
  });
});

describe("places that move", () => {
  it("leaves the layout as it is where none of them does, so that nothing is drawn again", () => {
    const layout = openTab(project(), page("sub.md"));
    expect(renamePath(layout, "other.md", "new.md")).toBe(layout);
    expect(mapPlaces(layout, (place) => place)).toBe(layout);
  });

  it("follows one into the steps and the closed tabs, and tells which tabs show another place", () => {
    const layout = openTab(project(), page("sub.md"));
    const closed = closeTab(layout, layout.panes[0]!.id, currentTab(layout).id);
    const told: string[] = [];
    const next = mapPlaces(
      openTab(closed, page("sub.md")),
      (place) => (place.path === "sub.md" ? { ...place, path: "new.md" } : place),
      (tab) => void told.push(tab.place.path!),
    );
    expect(open(next)).toEqual([["project.md", "new.md"]]);
    expect(next.closed.map((place) => place.path)).toEqual(["new.md"]);
    expect(told).toEqual(["sub.md"]);
  });
});

describe("a layout saved while Settings was a view", () => {
  const settings = { view: "settings" } as unknown as Place;
  const drop = (layout: Layout) => dropPlaces(layout, (place) => (place.view as string) === "settings");
  const places = (layout: Layout) => layout.panes.map((p) => p.tabs.map((t) => t.place));

  it("goes back to the page Settings was opened over, with no step left to it", () => {
    const l = drop(navigate(navigate(navigate(initialLayout(), page("a.md")), settings), page("b.md")));
    expect(currentTab(goBack(l)).place).toEqual(page("a.md"));
    const over = drop(navigate(navigate(initialLayout(), page("a.md")), settings));
    expect(places(over)).toEqual([[page("a.md")]]);
  });

  it("loses a tab, or a pane, that held only Settings, and keeps the others", () => {
    const tab = drop(openTab(navigate(initialLayout(), page("a.md")), settings));
    expect(places(tab)).toEqual([[page("a.md")]]);
    expect(currentTab(tab).place).toEqual(page("a.md"));
    const pane = drop(split(navigate(initialLayout(), page("a.md")), settings));
    expect(places(pane)).toEqual([[page("a.md")]]);
    expect(focusedPane(pane).id).toBe(pane.focus);
  });

  it("shows Home when Settings was all there was, and is left alone without it", () => {
    expect(places(drop(initialLayout(settings)))).toEqual([[HOME]]);
    const plain = navigate(initialLayout(), page("a.md"));
    expect(drop(plain)).toBe(plain);
  });

  it("forgets Settings among the closed tabs", () => {
    const l = openTab(navigate(initialLayout(), page("a.md")), settings);
    const closed = drop(closeTab(l, l.focus, currentTab(l).id));
    expect(closed.closed).toEqual([]);
  });
});
