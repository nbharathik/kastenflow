import { describe, expect, it } from "vitest";

import type { NoteMeta } from "../../lib/vault/types";
import { atHome, homePage, isHomePath, isHomePlace, saysHome, withOwnHome, withUsualHome } from "./home-page";
import { closeTab, HOME, initialLayout, navigate, openTab, split, type Layout, type Place } from "./tabs";

const note = (path: string, over: Partial<NoteMeta> = {}): NoteMeta => ({
  path,
  id: path,
  title: path,
  kind: "page",
  icon: null,
  cover: null,
  parent: null,
  project: null,
  tags: [],
  modified: 0,
  created: null,
  updated: null,
  excerpt: "",
  words: 0,
  props: {},
  locked: false,
  ...over,
});
const home = (path: string, over: Partial<NoteMeta> = {}) => note(path, { props: { home: true }, ...over });
const page = (path: string): Place => ({ view: "page", path });
const shown = (layout: Layout) => layout.panes.map((pane) => pane.tabs.map(({ place }) => place.path ?? place.view));

describe("which page is Home", () => {
  it("is the page that says so; a project's `home` says what its own home shows", () => {
    const own = home("library/home.md");
    expect(saysHome(own)).toBe(true);
    expect(saysHome(note("projects/p/_project.md", { kind: "project", props: { home: true } }))).toBe(false);
    for (const word of ["true", 1, "yes", null]) expect(saysHome(note("a.md", { props: { home: word } }))).toBe(false);
    expect(homePage([note("a.md"), own])).toBe(own);
    expect(homePage([note("a.md")])).toBeNull();
  });

  it("is the one made first where two say so, in whatever order they are listed", () => {
    const first = home("library/home.md", { created: "2027-01-01T09:00" });
    const later = home("library/a.md", { created: "2027-01-02T09:00" });
    // A copy made outside the app has the same time in it.
    const copy = home("library/home 2.md", { created: "2027-01-01T09:00" });
    for (const notes of [
      [first, later, copy],
      [copy, later, first],
      [later, copy, first],
    ])
      expect(homePage(notes)).toBe(first);
  });

  it("stands wherever a place says Home, and is Home itself", () => {
    const notes = [home("library/home.md"), note("a.md")];
    expect(atHome(notes, HOME)).toEqual(page("library/home.md"));
    expect(atHome(notes, page("a.md"))).toEqual(page("a.md"));
    expect(atHome([note("a.md")], HOME)).toEqual(HOME);
    expect(isHomePath(notes, "library/home.md")).toBe(true);
    expect(isHomePath(notes, undefined)).toBe(false);
    expect(isHomePlace(notes, HOME)).toBe(true);
    expect(isHomePlace(notes, page("library/home.md"))).toBe(true);
    expect(isHomePlace(notes, { view: "tasks" })).toBe(false);
  });
});

describe("the tabs, with a page in the place of Home", () => {
  const notes = [home("library/home.md"), note("a.md")];

  it("takes the place of Home in the tabs, in their steps and in the closed ones, and in nothing else", () => {
    const start = openTab(navigate(navigate(initialLayout(), page("a.md")), HOME), { view: "tasks" });
    const next = withOwnHome(start, notes);
    expect(shown(next)).toEqual([["library/home.md", "tasks"]]);
    expect(next.panes[0]!.tabs[0]!.back.map((step) => step.path ?? step.view)).toEqual(["library/home.md", "a.md"]);
    expect(next.panes[0]!.active).toBe(start.panes[0]!.active);
    const closed = withOwnHome(closeTab(start, start.panes[0]!.id, start.panes[0]!.tabs[0]!.id), notes);
    expect(closed.closed.map((place) => place.path ?? place.view)).toEqual(["library/home.md"]);
  });

  it("is the same layout where nothing says Home, or no page is it", () => {
    const layout = navigate(initialLayout(), page("a.md"));
    const away = { ...layout, panes: layout.panes.map((pane) => ({ ...pane, tabs: pane.tabs.map((tab) => ({ ...tab, back: [] })) })) };
    expect(withOwnHome(away, notes)).toBe(away);
    const usual = initialLayout();
    expect(withOwnHome(usual, [note("a.md")])).toBe(usual);
  });

  it("leaves no second tab of the page in a pane that shows it already, and goes to the one there is", () => {
    const layout = openTab(openTab(initialLayout(), page("library/home.md")), page("a.md"));
    const atUsual = { ...layout, panes: layout.panes.map((pane) => ({ ...pane, active: pane.tabs[0]!.id })) };
    const next = withOwnHome(atUsual, notes);
    expect(shown(next)).toEqual([["library/home.md", "a.md"]]);
    expect(next.panes[0]!.tabs.find((tab) => tab.id === next.panes[0]!.active)!.place).toEqual(page("library/home.md"));
    // One in each pane is fine.
    expect(shown(withOwnHome(split(initialLayout(), HOME), notes))).toEqual([["library/home.md"], ["library/home.md"]]);
  });

  it("gives the usual Home back where the page stood", () => {
    const own = withOwnHome(openTab(initialLayout(), page("a.md")), notes);
    const back = withUsualHome(own, "library/home.md");
    expect(shown(back)).toEqual([["home", "a.md"]]);
    expect(back.panes[0]!.tabs[0]!.place).toEqual(HOME);
    expect(withUsualHome(back, "library/home.md")).toBe(back);
  });
});
