// What the box of Ctrl+K lists, and in which order.

import { beforeEach, describe, expect, it } from "vitest";

import type { Found, FoundNotes } from "../../../../../lib/vault/search-types";
import type { BoardInfo, DeckInfo, NoteMeta, SourceInfo, TaskRow } from "../../../../../lib/vault/types";
import { usePageJump } from "../../../page/jump";
import { useWorkspace } from "../../../store";
import { derive } from "../../../store-layout";
import { initialLayout } from "../../../tabs";
import { takeSettingsJump } from "../../../views/settings/jump";
import { paletteGroups, type PaletteInput } from "./index";

const NOW = new Date(2026, 9, 10, 12).getTime();
const DAY = 86_400_000;

const note = (path: string, title: string, more: Partial<NoteMeta> = {}): NoteMeta => ({
  path, id: path, title, kind: "page", icon: null, cover: null, parent: null, project: null, tags: [], modified: NOW - DAY, created: null, updated: null, excerpt: "", words: 1, props: {}, locked: false, ...more,
});
const NOTES = [
  note("library/kiln.md", "Kiln firing", { tags: ["pottery"], modified: NOW - 3 * DAY }),
  note("library/glaze.md", "Glaze recipes", { tags: ["pottery"], modified: NOW - 40 * DAY }),
  note("library/trip.md", "Trip"),
  note("projects/photo/_project.md", "Photo organiser", { kind: "project", project: "photo", modified: NOW - 2 * DAY }),
  note("projects/photo/plan.md", "Trip plan", { project: "photo", modified: NOW }),
];
const DECKS = [{ path: "projects/photo/talk.deck", title: "Trip talk", project: "photo", slides: 5, modified: NOW - DAY, size: 1, problem: null }] as DeckInfo[];
const BOARDS = [{ path: "library/trip.canvas", title: "Trip", project: null, nodes: 1, modified: NOW - 9 * DAY }] as BoardInfo[];
const PDFS = [{ path: "sources/primer.pdf", title: "A primer on trip sleep", highlights: 2, bytes: 1, modified: NOW }] as SourceInfo[];
const TASKS: TaskRow[] = [
  { path: "library/kiln.md", title: "Kiln firing", icon: null, line: 4, done: false, text: "Book the **trip** kiln", due: "2026-10-11" },
  { path: "library/kiln.md", title: "Kiln firing", icon: null, line: 5, done: true, text: "Trip done", due: null },
];

const hit = (path: string, title: string, more: Partial<Found> = {}): Found => ({ path, title, icon: null, kind: "page", project: null, snippet: "words round the hit", titleMarks: [], snippetMarks: [[0, 5]], heading: null, near: false, ...more });
const found = (hits: Found[], meant: string | null = null): FoundNotes => ({ hits, meant, more: false });

const input = (query: string, more: Partial<PaletteInput> = {}): PaletteInput => ({
  query, notes: NOTES, boards: BOARDS, decks: DECKS, diagrams: [], sources: PDFS, tasks: TASKS, recent: [], found: null, foundFor: "", picked: null, open: null, here: undefined, searches: [], keep: () => {}, now: NOW, ...more,
});
const groups = (query: string, more: Partial<PaletteInput> = {}) => paletteGroups(input(query, more));
const group = (id: string, query: string, more: Partial<PaletteInput> = {}) => groups(query, more).find((g) => g.id === id)?.rows ?? [];
const labels = (id: string, query: string, more: Partial<PaletteInput> = {}) => group(id, query, more).map((r) => r.label);

beforeEach(() => {
  localStorage.clear();
  useWorkspace.setState({ ...derive(initialLayout()), notes: NOTES, stack: [], recent: [], toasts: [] });
});

describe("the empty box", () => {
  const open = "library/kiln.md";
  const at = { recent: [open, "projects/photo/talk.deck", "library/trip.canvas", "library/glaze.md"], open, here: NOTES[0] };

  it("starts Recent with the page before, never with the one that is open", () => {
    expect(labels("recent", "", at)).toEqual(["Trip talk", "Trip", "Glaze recipes", "Trip plan", "Trip", "Photo organiser"]);
    expect(labels("recent", "", { ...at, open: null, here: undefined })[0]).toBe("Kiln firing");
  });

  it("lists what fits the open page, then recent, searches and commands", () => {
    useWorkspace.getState().openPath(open);
    const all = groups("", { ...at, searches: ["stoneware"] });
    expect(all.map((g) => g.name)).toEqual(["This page", "Recent", "Recent searches", "Commands"]);
    expect(all[0]!.rows.map((r) => r.key)).toEqual(["cmd:sections-deck", "cmd:move", "cmd:duplicate", "cmd:page-history", "cmd:ask-page"]);
    expect(all[2]!.rows[0]).toMatchObject({ label: "stoneware", fill: "stoneware", stay: true });
    expect(all[3]!.rows.some((r) => all[0]!.rows.some((h) => h.key === r.key))).toBe(false);
  });

  it("offers the words picked in the page first", () => {
    expect(groups("", { picked: "cone six" })[0]!.rows[0]).toMatchObject({ label: "Search for “cone six”", fill: "cone six" });
  });

  it("says where things live and when they changed", () => {
    const [talk, board, glaze] = group("recent", "", at);
    expect([talk!.detail, talk!.fact]).toEqual(["5 slides, in Photo organiser", "yesterday"]);
    expect(board!.detail).toBe("Whiteboard");
    expect(glaze!.fact).toMatch(/\d/);
  });
});

describe("the box with words in it", () => {
  it("puts exact names first, then places, to-dos, sources, commands and settings, then the text, and loose commands last", () => {
    const all = groups("trip", { found: found([hit("library/glaze.md", "Glaze recipes")]), foundFor: "trip" });
    const ids = all.map((g) => g.id);
    expect(all[0]!.rows.map((r) => r.path)).toEqual(["library/trip.md", "library/trip.canvas"]);
    expect(ids.slice(0, 4)).toEqual(["best", "go", "tasks", "sources"]);
    expect(ids.filter((id) => id !== "loose").slice(-2)).toEqual(["text", "more"]);
  });

  it("leads to “New page” for a new project, and says why", () => {
    expect(group("best", "new project")).toMatchObject([{ label: "New page", detail: "A page with pages inside it is a project" }]);
    expect(group("best", "new page")).toMatchObject([{ label: "New page", detail: undefined }]);
    // A view with the very word comes before it.
    const keys = groups("> project")[0]!.rows.map((r) => r.key);
    expect(keys.indexOf("cmd:projects")).toBe(0);
    expect(keys).toContain("cmd:new-page");
  });

  it("puts a command that fits only by its search words after the notes that hold the word", () => {
    const ids = groups("plan", { found: found([hit("library/glaze.md", "Glaze recipes")]), foundFor: "plan" }).map((g) => g.id);
    expect(ids.indexOf("loose")).toBeGreaterThan(ids.indexOf("text"));
    expect(ids).not.toContain("commands");
  });

  it("never moves a row above the text when the text comes late", () => {
    const before = groups("trip");
    const after = groups("trip", { found: found([hit("library/glaze.md", "Glaze recipes"), hit("library/trip.md", "Trip")]), foundFor: "trip" });
    const above = (all: typeof before) => all.filter((g) => g.id !== "text" && g.id !== "more").flatMap((g) => g.rows.map((r) => r.key));
    expect(above(after)).toEqual(above(before));
    // A page that is listed above is not listed twice.
    expect(after.find((g) => g.id === "text")!.rows.map((r) => r.path)).toEqual(["library/glaze.md"]);
  });

  it("takes a command or a view typed out whole as that one", () => {
    expect(labels("best", "new studio")).toEqual([]);
    expect(labels("best", "quick note")).toEqual(["Quick note"]);
    expect(labels("best", "trash")).toEqual(["Go to Trash"]);
    // The setting with the word in it stays below.
    const keys = groups("trash").flatMap((g) => g.rows.map((r) => r.key));
    expect(keys.indexOf("cmd:trash")).toBe(0);
  });

  it("finds open to-dos by their words and opens the page at them", () => {
    const rows = group("tasks", "kiln book");
    expect(rows.map((r) => [r.label, r.detail, r.fact])).toEqual([["Book the trip kiln", "Kiln firing", "Tomorrow"]]);
    expect(labels("tasks", "trip done")).toEqual([]);
    rows[0]!.run("here");
    expect(useWorkspace.getState().place.path).toBe("library/kiln.md");
    expect(usePageJump.getState().jump?.find).toEqual(["Book the **trip** kiln", "Book the trip kiln"]);
  });

  it("opens a PDF in the reader", () => {
    group("sources", "primer")[0]!.run("here");
    expect(useWorkspace.getState().place).toEqual({ view: "highlights", path: "sources/primer.pdf" });
  });

  it("finds a setting by its name and by its other words, without typing settings first", () => {
    expect(labels("settings", "interface size")).toContain("Interface size");
    const typos = group("settings", "typos");
    expect(typos.map((r) => r.label)).toContain("Check spelling");
    typos.find((r) => r.label === "Check spelling")!.run("here");
    expect(takeSettingsJump()).toMatchObject({ row: expect.stringContaining("spellcheck") as string });
  });

  it("lists notes with most of the words last, and what was meant first", () => {
    const some = found([hit("library/a.md", "Near one", { near: true }), hit("library/b.md", "Whole one")], "kiln");
    const rows = group("text", "kilm", { found: some, foundFor: "kilm" });
    expect(rows.map((r) => r.label)).toEqual(["Did you mean “kiln”?", "Whole one", "Near one"]);
    expect(rows[0]).toMatchObject({ fill: "kiln", stay: true });
    // The answer to the words before says nothing about these.
    expect(labels("text", "kilmm", { found: some, foundFor: "kilm" })[0]).toBe("Whole one");
  });

  it("ends with making a page, searching everything and keeping the search", () => {
    expect(labels("more", "stoneware")).toEqual(["New page “stoneware”", "Search everything for “stoneware”", "Save “stoneware” as a collection…"]);
    expect(labels("more", "tag:pottery kiln")[0]).toBe("Search everything for “tag:pottery kiln”");
    expect(labels("more", "kiln", { askMeaning: () => {} }).at(-1)).toBe("Find notes about “kiln” by meaning");
  });

  it("lists what else can be done with a page, and changes a command's key", () => {
    expect(group("go", "kiln")[0]!.actions!().map((a) => a.id)).toEqual(["beside", "tab", "copy-link", "move", "duplicate", "trash"]);
    group("best", "new project")[0]!.actions!()[0]!.run();
    expect(takeSettingsJump()).toEqual({ group: "shortcuts", row: "shortcuts.key.new-page" });
  });
});

describe("the signs that narrow it", () => {
  it("lists commands alone after >", () => {
    expect(groups(">").map((g) => g.id)).toEqual(["commands"]);
    expect(groups("> new project")[0]!.rows[0]!.label).toBe("New page");
    expect(groups(">kiln firing")).toEqual([]);
  });

  it("lists tags after #", () => {
    const all = groups("#pot");
    expect(all[0]!.rows.map((r) => [r.label, r.detail])).toEqual([["#pottery", "2 notes"]]);
    expect(all.map((g) => g.id)).toEqual(["tags", "more"]);
    all[0]!.rows[0]!.run("here");
    expect(useWorkspace.getState().place).toEqual({ view: "tags", path: "#pottery" });
  });

  it("shows the slides that hold the words, after the text of the notes", () => {
    const slide = { id: "s-2", number: 2, title: "Kiln repairs", titleRanges: [[0, 4]], snippet: "", ranges: [], inNotes: false, has: [], copies: [] };
    const slides = { decks: [{ path: "library/k.deck", title: "Kiln talk", project: null, modified: NOW, of: 2, slides: [slide] }], total: 1, waiting: 0 } as unknown as PaletteInput["slides"];
    expect(group("slides", "kiln", { slides })).toMatchObject([{ label: "Kiln repairs", detail: "slide 2 in Kiln talk", path: "library/k.deck" }]);
    const ids = groups("kiln", { slides }).map((g) => g.id);
    expect(ids.indexOf("slides")).toBe(ids.length - 2);
  });
});
