// Home's Recent: the list, its filters, what is
// remembered, the keys, and what it says when there is nothing to show.

import { readFileSync } from "node:fs";
import { join } from "node:path";

import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeAll, afterEach, beforeEach, describe, expect, it } from "vitest";

import { fetchPutOff } from "../../lib/later";
import { useShell } from "../../lib/store";
import type { BoardInfo, DeckInfo, DiagramInfo, NoteMeta } from "../../lib/vault/types";
import { OpenMenuHost } from "../../shell/open-menu";
import { useBoards } from "../boards/store";
import { useDiagrams } from "../diagrams/store";
import { useDecks } from "../slides/store";
import { usePrefs } from "../workspace/prefs";
import { useWorkspace } from "../workspace/store";
import { derive } from "../workspace/store-layout";
import { initialLayout } from "../workspace/tabs";
import { RecentList } from "./RecentList";

// As once the window has rested a moment.
beforeAll(fetchPutOff);

const NOW = Date.now();
const MIN = 60_000;

const note = (path: string, title: string, over: Partial<NoteMeta> = {}): NoteMeta => ({
  path,
  id: null,
  title,
  kind: "page",
  icon: null,
  cover: null,
  parent: null,
  project: null,
  tags: [],
  modified: NOW - 90 * MIN,
  created: null,
  updated: null,
  excerpt: "",
  words: 0,
  props: {},
  locked: false,
  ...over,
});
const board = (path: string, title: string, minutes: number, project: string | null = null): BoardInfo => ({ path, title, project, nodes: 2, modified: NOW - minutes * MIN });
const deck = (path: string, title: string, minutes: number): DeckInfo => ({ path, title, project: null, slides: 3, modified: NOW - minutes * MIN, size: 1, problem: null });
const diagram = (path: string, title: string, minutes: number): DiagramInfo => ({ path, title, project: null, pages: 1, modified: NOW - minutes * MIN, size: 1, preview: "fresh", problem: null });

const TRIP = note("projects/trip/_project.md", "Trip", { kind: "project", project: "trip", id: "T", modified: NOW - 500 * MIN });
const NOTES = [
  TRIP,
  note("projects/trip/pages/roadmap.md", "Roadmap", { project: "trip", modified: NOW - 5 * MIN }),
  note("library/ideas.md", "Ideas", { modified: NOW - 30 * MIN }),
  note("inbox/call.md", "Call the printer", { kind: "card", modified: NOW - 20 * MIN }),
];
const BOARDS = [board("projects/trip/launch.canvas", "Launch plan", 10, "trip")];
const DECKS = [deck("library/pitch.deck", "Pitch", 15)];

const state = () => useWorkspace.getState();
const list = () => screen.getByRole("grid", { name: "Recent items" });
const rows = () => within(list()).getAllByRole("row");
const titles = () => rows().map((r) => r.querySelector(".ui-row-title")?.textContent);
const current = () => list().querySelector("[data-current] .ui-row-title")?.textContent;
const filterButton = () => screen.getByRole("button", { name: "Filter the recent list" });
/** The choices of one filter, as its menu has them. */
function choices(filter: RegExp) {
  fireEvent.click(filterButton());
  fireEvent.click(screen.getByRole("menuitem", { name: filter }));
  return within(screen.getByRole("dialog")).getAllByRole("option");
}
const choose = (filter: RegExp, name: RegExp) => fireEvent.click(choices(filter).find((o) => name.test(o.textContent ?? ""))!);
/** The chips of the filters that are on. */
const on = () => within(screen.queryByRole("group", { name: "Filters that are on" }) ?? document.createElement("div")).queryAllByRole("button", { name: /: / }).map((b) => b.getAttribute("aria-label")).filter((l) => !l?.startsWith("Remove"));
function field() {
  if (!screen.queryByRole("combobox", { name: "Filter by title" })) fireEvent.keyDown(document.body, { key: "/" });
  return screen.getByRole("combobox", { name: "Filter by title" }) as HTMLInputElement;
}

function setup(over: { notes?: NoteMeta[]; boards?: BoardInfo[]; decks?: DeckInfo[]; diagrams?: DiagramInfo[]; recent?: string[]; ready?: boolean } = {}) {
  useBoards.setState({ list: over.boards ?? BOARDS, loaded: true });
  useDecks.setState({ list: over.decks ?? DECKS, loaded: true });
  useDiagrams.setState({ list: over.diagrams ?? [], loaded: true });
  useWorkspace.setState({ client: null, notes: over.notes ?? NOTES, recent: over.recent ?? [], ready: over.ready ?? true, ...derive(initialLayout()), stack: [], stackOpen: false, toasts: [] });
  return render(
    <>
      <RecentList />
      <OpenMenuHost />
    </>,
  );
}

beforeEach(() => {
  localStorage.clear();
  usePrefs.setState({ homeFilter: "all", homeProject: null, homeLayout: "list", newTabs: false });
  useShell.setState({ paletteOpen: false, paletteQuery: "" });
});
afterEach(cleanup);

describe("Home's recent list", () => {
  it("lists what changed last first, each with its kind, project and how long ago", () => {
    setup();
    expect(titles()).toEqual(["Roadmap", "Launch plan", "Pitch", "Call the printer", "Ideas", "Trip"]);
    const roadmap = rows()[0]!;
    expect(roadmap.textContent).toContain("Page");
    expect([...roadmap.querySelectorAll(".ui-row-fact")].map((f) => f.textContent)).toEqual(["Trip", "5m"]);
    expect(rows()[1]!.textContent).toContain("Whiteboard");
    expect(rows()[2]!.textContent).toContain("Deck");
    expect(rows()[3]!.textContent).toContain("Card");
  });

  it("leads with what was opened lately", () => {
    setup({ recent: ["library/ideas.md"] });
    expect(titles().slice(0, 2)).toEqual(["Ideas", "Roadmap"]);
  });

  it("opens a row where its thing is", () => {
    setup();
    fireEvent.click(screen.getByText("Launch plan"));
    expect(state().place).toEqual({ view: "boards", path: "projects/trip/launch.canvas" });
    fireEvent.click(screen.getByText("Pitch"));
    expect(state().place).toEqual({ view: "slides", path: "library/pitch.deck" });
  });

  it("gives a row the Open menu on a right-click", () => {
    setup();
    fireEvent.contextMenu(rows()[0]!);
    const labels = within(screen.getByRole("menu", { name: "Open" })).getAllByRole("menuitem").map((el) => el.querySelector("span.flex-1")?.textContent);
    expect(labels.slice(0, 3)).toEqual(["Full page", "Side peek", "Center peek"]);
  });
});

describe("the filters", () => {
  it("are out of sight until one is on, which shows as a chip and is remembered", () => {
    const first = setup();
    expect(on()).toEqual([]);
    expect(screen.queryByRole("combobox")).toBeNull();
    choose(/^Kind/, /^Whiteboards/);
    expect(titles()).toEqual(["Launch plan"]);
    expect(on()).toEqual(["Kind: Whiteboards"]);
    expect(JSON.parse(localStorage.getItem("kasten.prefs")!).homeFilter).toBe("board");
    first.unmount();
    setup();
    expect(on()).toEqual(["Kind: Whiteboards"]);
    expect(titles()).toEqual(["Launch plan"]);
    fireEvent.click(screen.getByRole("button", { name: "Remove filter: Kind" }));
    expect(titles()).toHaveLength(6);
    expect(usePrefs.getState().homeFilter).toBe("all");
  });

  it("leave out a kind there is none of, until there is one", () => {
    const words = () => choices(/^Kind/).map((o) => o.textContent?.replace(/\d+$/, ""));
    const first = setup();
    expect(words()).toEqual(["Pages", "Cards", "Whiteboards", "Decks"]);
    first.unmount();
    setup({ diagrams: [diagram("library/flow.drawio", "Flow", 3)], notes: [...NOTES, note("inbox/clip.md", "A clip", { kind: "card", tags: ["capture"] })] });
    expect(words()).toEqual(["Pages", "Cards", "Whiteboards", "Decks", "Diagrams", "Captures"]);
    fireEvent.click(within(screen.getByRole("dialog")).getByRole("option", { name: /Captures/ }));
    expect(titles()).toEqual(["A clip"]);
  });

  it("come back as they were, even when what they show is gone, and the empty list says that one is on", () => {
    usePrefs.getState().set({ homeFilter: "diagram" });
    setup();
    expect(on()).toEqual(["Kind: Diagrams"]);
    expect(screen.getByRole("status").textContent).toContain("No diagrams yet. A filter is on.");
    fireEvent.click(screen.getByRole("button", { name: "Clear the filter" }));
    expect(usePrefs.getState().homeFilter).toBe("all");
    expect(titles()).toHaveLength(6);
  });

  it("ignore a remembered kind they do not know, and a project that is gone", () => {
    usePrefs.setState({ homeFilter: "sideways", homeProject: "gone" });
    setup();
    expect(on()).toEqual([]);
    expect(titles()).toHaveLength(6);
  });

  it("narrow the list to a project, remembered, and to what is in none", () => {
    setup();
    choose(/^Project/, /^Trip/);
    expect(titles()).toEqual(["Roadmap", "Launch plan", "Trip"]);
    expect(usePrefs.getState().homeProject).toBe("trip");
    expect(on()).toEqual(["Project: Trip"]);
    choose(/^Project/, /^No project/);
    expect(titles()).toEqual(["Pitch", "Call the printer", "Ideas"]);
  });

  it("have no project while there are no projects", () => {
    setup({ notes: [note("library/ideas.md", "Ideas")] });
    fireEvent.click(filterButton());
    expect(screen.queryByRole("menuitem", { name: /^Project/ })).toBeNull();
  });

  it("narrow the list as you type, put the better matches first, and clear with Escape", async () => {
    setup({ notes: [...NOTES, note("library/travel.md", "Plan the travel"), note("library/x.md", "Airplane")] });
    fireEvent.change(field(), { target: { value: "plan" } });
    await waitFor(() => expect(titles()).toEqual(["Plan the travel", "Launch plan", "Airplane"]));
    fireEvent.keyDown(field(), { key: "Escape" });
    expect(field().value).toBe("");
    await waitFor(() => expect(titles()).toHaveLength(8));
    fireEvent.keyDown(field(), { key: "Escape" });
    expect(screen.queryByRole("combobox", { name: "Filter by title" })).toBeNull();
  });

  it("count the rows that show, and search everywhere for the rest", async () => {
    const many = Array.from({ length: 14 }, (_, i) => note(`library/n${i}.md`, `Note ${i}`, { modified: NOW - i * MIN }));
    setup({ notes: many, boards: [], decks: [] });
    expect(titles()).toHaveLength(8);
    expect(screen.getByText("8 of 14")).toBeTruthy();
    // No row is hidden by its place in the list: the count would be wrong.
    expect(readFileSync(join(process.cwd(), "src/features/home/recent.css"), "utf8")).not.toContain("nth-child");
    fireEvent.change(field(), { target: { value: "note" } });
    await waitFor(() => expect(screen.getByText("8 of 14")).toBeTruthy());
    fireEvent.click(screen.getByRole("button", { name: "Search everywhere" }));
    expect(useShell.getState().paletteOpen).toBe(true);
    expect(useShell.getState().paletteQuery).toBe("note");
  });
});

describe("the keys", () => {
  it("send / to the field from anywhere that is not a field", () => {
    setup();
    const other = document.createElement("input");
    document.body.append(other);
    other.focus();
    fireEvent.keyDown(other, { key: "/" });
    expect(screen.queryByRole("combobox")).toBeNull();
    expect(document.activeElement).toBe(other);
    other.remove();
    fireEvent.keyDown(document.body, { key: "/", ctrlKey: true });
    expect(screen.queryByRole("combobox")).toBeNull();
    fireEvent.keyDown(document.body, { key: "/" });
    expect(document.activeElement).toBe(screen.getByRole("combobox", { name: "Filter by title" }));
  });

  it("leave / alone behind an open dialog, and when another view took the key", () => {
    setup();
    const dialog = document.createElement("div");
    dialog.setAttribute("role", "dialog");
    dialog.setAttribute("aria-modal", "true");
    document.body.append(dialog);
    expect(fireEvent.keyDown(document.body, { key: "/" })).toBe(true);
    expect(screen.queryByRole("combobox")).toBeNull();
    dialog.remove();
    const taken = new KeyboardEvent("keydown", { key: "/", bubbles: true, cancelable: true });
    taken.preventDefault();
    act(() => void document.body.dispatchEvent(taken));
    expect(screen.queryByRole("combobox")).toBeNull();
  });

  it("move through the list with the arrows, from the page and from the field, with one stop for Tab", () => {
    setup();
    expect(list().tabIndex).toBe(0);
    fireEvent.keyDown(document.body, { key: "ArrowDown" });
    expect(current()).toBe("Roadmap");
    fireEvent.keyDown(list(), { key: "ArrowDown" });
    expect(current()).toBe("Launch plan");
    fireEvent.keyDown(list(), { key: "End" });
    expect(current()).toBe("Trip");
    fireEvent.keyDown(list(), { key: "ArrowDown" });
    expect(current()).toBe("Trip");
    fireEvent.keyDown(list(), { key: "Home" });
    expect(current()).toBe("Roadmap");
    fireEvent.keyDown(field(), { key: "ArrowDown" });
    expect(current()).toBe("Launch plan");
    expect(document.activeElement).toBe(field());
  });

  it("open the row they are on with Enter, and to the right with Ctrl+Alt+Enter as a click does", () => {
    setup();
    fireEvent.keyDown(field(), { key: "ArrowDown" });
    fireEvent.keyDown(field(), { key: "Enter" });
    expect(state().place).toEqual({ view: "page", path: "projects/trip/pages/roadmap.md" });
    act(() => state().go({ view: "home" }));
    fireEvent.keyDown(list(), { key: "ArrowDown" });
    fireEvent.keyDown(list(), { key: "Enter", ctrlKey: true, altKey: true });
    expect(state().layout.panes).toHaveLength(2);
    expect(state().place).toEqual({ view: "boards", path: "projects/trip/launch.canvas" });
  });
});

describe("the layout and what is shown while there is nothing", () => {
  it("switches to a denser grid, remembered", () => {
    setup();
    fireEvent.click(screen.getByRole("button", { name: "Show as a grid" }));
    expect(list().className).toContain("kasten-home-grid");
    expect(rows()[0]!.querySelector(".ui-row-detail")?.textContent).toBe("Trip · 5m");
    expect(JSON.parse(localStorage.getItem("kasten.prefs")!).homeLayout).toBe("grid");
    expect(screen.getByRole("button", { name: "Show as rows" })).toBeTruthy();
  });

  it("says in one line when nothing matches, and takes the filter off", async () => {
    setup();
    fireEvent.change(field(), { target: { value: "zzz" } });
    const status = await screen.findByRole("status");
    expect(status.textContent).toContain("Nothing called “zzz”. A filter is on.");
    fireEvent.click(within(status).getByRole("button", { name: "Clear the filter" }));
    await waitFor(() => expect(titles()).toHaveLength(6));
  });

  it("says the vault is empty when it is", () => {
    setup({ notes: [], boards: [], decks: [] });
    expect(screen.getByRole("status").textContent).toContain("Nothing here yet.");
    expect(screen.queryByRole("button", { name: "Clear the filter" })).toBeNull();
  });

  it("draws two rows fewer in a short window, and counts and reaches only what is drawn", () => {
    const usual = window.matchMedia;
    window.matchMedia = ((query: string) => ({ ...usual(query), matches: query === "(max-height: 820px)" })) as typeof window.matchMedia;
    try {
      setup({ notes: Array.from({ length: 14 }, (_, i) => note(`library/n${i}.md`, `Note ${i}`, { modified: NOW - i * MIN })), boards: [], decks: [] });
      expect(titles()).toHaveLength(8);
      expect(screen.getByText("8 of 14")).toBeTruthy();
    } finally {
      window.matchMedia = usual;
    }
  });

  it("holds the rows' places until the vault has answered", () => {
    setup({ notes: [], boards: [], decks: [], ready: false });
    const waiting = screen.getByRole("status");
    expect(waiting.getAttribute("aria-busy")).toBe("true");
    expect(waiting.querySelectorAll(".is-skeleton")).toHaveLength(8);
    expect(waiting.textContent).toBe("");
  });
});
