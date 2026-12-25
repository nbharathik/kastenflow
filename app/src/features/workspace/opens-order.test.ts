// The one order that decides where a page opens, as a table: what is asked,
// what is known, and what comes of it.

import { afterEach, beforeEach, describe, expect, it } from "vitest";

import type { NoteMeta } from "../../lib/vault/types";
import { usePeek } from "../peek/store";
import { wayToOpen, type Situation, type Way } from "./go-how";
import { howFromPage, howFromSidebar, openFromView } from "./open-how";
import { opensChoice, ownChoicesInside } from "./opens-in";
import { usePrefs } from "./prefs";
import { derive, type OpenHow } from "./store-layout";
import { useWorkspace } from "./store";
import { initialLayout, navigate, type Place } from "./tabs";

const at = (path: string): Place => ({ view: path.endsWith(".deck") ? "slides" : "page", path });
const FULL: Way = { how: "here" };
const SIDE: Way = { peek: "side" };
const STAY: Way = { peek: null };

describe("where a page opens", () => {
  const rows: [string, OpenHow, string, Partial<Situation>, Way][] = [
    // 1. A key held or a way picked from the Open menu wins over all.
    ["a new tab asked for", "tab", "b.md", { chosen: "peek-side", peekOpen: "side", beside: true }, { how: "tab" }],
    ["a full page asked for", "full", "b.md", { chosen: "peek-side", peekOpen: "side", beside: true, peekMode: "side" }, FULL],
    ["a center peek asked for", "peek-center", "b.md", { chosen: "tab" }, { peek: "center" }],
    // 2. In a peek, or in the list it stands beside: it stays there.
    ["a link in a peek", "peek", "b.md", { peekOpen: "center", chosen: "here" }, STAY],
    ["a row beside the peek", "here", "b.md", { peekOpen: "side", beside: true, chosen: "tab" }, STAY],
    ["the sidebar while a peek is open", "here", "b.md", { peekOpen: "side" }, FULL],
    // 3. What the page was told, itself or by what it is in.
    ["a page told to peek", "here", "b.md", { chosen: "peek-side" }, SIDE],
    ["a page told to open in full, from a view that peeks", "peek", "b.md", { chosen: "here", peekMode: "side" }, FULL],
    ["a project's own page, from a view that peeks", "peek", "b.md", { project: true, peekMode: "side" }, FULL],
    // 6. Settings.
    ["a view, with side peeks chosen", "peek", "b.md", { peekMode: "side" }, SIDE],
    ["a view, with nothing chosen", "peek", "b.md", {}, FULL],
    ["a link, with nothing chosen", "here", "b.md", {}, FULL],
    // A deck has no peek.
    ["a deck told to peek", "here", "b.deck", { chosen: "peek-side" }, FULL],
  ];
  it.each(rows)("%s", (_name, asked, path, patch, way) => {
    const layout = navigate(initialLayout(), at("a.md"));
    expect(wayToOpen(asked, at(path), { current: at("a.md"), layout, newTabs: false, peekMode: "full", peekOpen: null, ...patch })).toEqual(way);
  });
});

const note = (path: string, patch: Partial<NoteMeta> = {}): NoteMeta => ({ id: path, path, title: path, kind: "page", project: "trip", tags: [], ...patch }) as NoteMeta;
const PROJECT = "projects/trip/project.md";
const [ONE, TWO, THREE] = ["one", "two", "three"].map((name) => `projects/trip/${name}.md`) as [string, string, string];
const vault = (told: Record<string, string> = {}): NoteMeta[] =>
  [note(PROJECT, { kind: "project" }), note(ONE), note(TWO, { parent: ONE }), note(THREE, { parent: TWO }), note("library/loose.md", { project: null })].map((n) => (told[n.path] ? { ...n, opens: told[n.path] } : n));

describe("the nearest choice", () => {
  const rows: [string, Record<string, string>, string, [string, string] | null][] = [
    ["nothing chosen", {}, THREE, null],
    ["the project, three levels up", { [PROJECT]: "peek-side" }, THREE, ["peek-side", PROJECT]],
    ["the page's own, over the project's", { [PROJECT]: "peek-side", [THREE]: "here" }, THREE, ["here", THREE]],
    ["a page in full, with the pages in it", { [PROJECT]: "peek-side", [TWO]: "here" }, THREE, ["here", TWO]],
    ["beside that page, the project's still", { [PROJECT]: "peek-side", [TWO]: "here" }, ONE, ["peek-side", PROJECT]],
    ["a value nobody knows counts as none", { [PROJECT]: "peek-side", [THREE]: "popup" }, THREE, ["peek-side", PROJECT]],
    ["the project's own page", { [PROJECT]: "peek-side" }, PROJECT, null],
    ["a page outside the project", { [PROJECT]: "peek-side" }, "library/loose.md", null],
  ];
  it.each(rows)("%s", (_name, told, path, want) => {
    const choice = opensChoice(vault(told), path);
    expect(choice && [choice.opens, choice.from.path]).toEqual(want);
  });

  it("ends where pages name each other as their parent", () => {
    const round = [note(ONE, { parent: TWO, project: null }), note(TWO, { parent: ONE, project: null })];
    expect(opensChoice(round, ONE)).toBeNull();
    expect(ownChoicesInside(round, round[0]!)).toEqual([]);
  });

  it("counts the pages inside that choose for themselves", () => {
    const notes = vault({ [TWO]: "tab", [THREE]: "here" });
    expect(ownChoicesInside(notes, notes[0]!).map((n) => n.path)).toEqual([TWO, THREE]);
    expect(ownChoicesInside(notes, notes[1]!).map((n) => n.path)).toEqual([TWO, THREE]);
    expect(ownChoicesInside(notes, notes[2]!).map((n) => n.path)).toEqual([THREE]);
  });
});

describe("a project told to open its pages in a side peek", () => {
  beforeEach(() => {
    localStorage.clear();
    usePeek.setState({ peek: null, back: [], forward: [], row: null, closed: null, growing: false });
    usePrefs.setState({ peekMode: "full", pageLinksOpen: "here", sidebarOpens: null });
    useWorkspace.setState({ ...derive(initialLayout()), notes: vault({ [PROJECT]: "peek-side" }) });
  });
  afterEach(() => useWorkspace.setState({ notes: [] }));
  const open = (path: string, how: OpenHow) => useWorkspace.getState().openPath(path, how);
  const shown = () => usePeek.getState().peek ?? useWorkspace.getState().place;
  const ways: [string, (path: string) => void][] = [
    ["the sidebar", (path) => open(path, howFromSidebar({}, path))],
    ["a link", (path) => open(path, howFromPage({}, "library/loose.md", path))],
    ["a list", (path) => openFromView(path, {}, null)],
    ["a list with a way of its own", (path) => openFromView(path, {}, "tab")],
  ];

  it.each(ways)("does so three levels down, from %s", (_name, press) => {
    press(THREE);
    expect(shown()).toEqual({ path: THREE, mode: "side" });
  });

  it.each(ways)("opens a sub-page told so, and the pages in it, in full from %s", (_name, press) => {
    useWorkspace.setState({ notes: vault({ [PROJECT]: "peek-side", [TWO]: "here" }) });
    for (const path of [TWO, THREE]) {
      press(path);
      expect(shown()).toEqual({ view: "page", path });
    }
  });

  it("opens in full again once the choice is cleared, and with a key its own way", () => {
    ways[1]![1](ONE);
    expect(usePeek.getState().peek?.path).toBe(ONE);
    usePeek.getState().close();
    useWorkspace.setState({ notes: vault() });
    ways[1]![1](ONE);
    expect(shown()).toEqual({ view: "page", path: ONE });
    expect(howFromPage({ ctrlKey: true }, undefined, THREE)).toBe("tab");
  });
});
