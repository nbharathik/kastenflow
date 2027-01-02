import { describe, expect, it } from "vitest";

import type { BoardInfo, DeckInfo, DiagramInfo, NoteMeta } from "../../lib/vault/types";
import { NO_CHOICE, NO_PROJECT } from "./recent-choice";
import { countTypes, leftOut, pick, type Query, type Sources } from "./recent-items";

let made = 0;
const note = (path: string, over: Partial<NoteMeta> = {}): NoteMeta => ({
  path,
  id: `n${made++}`,
  title: path.split("/").pop()!.replace(/\.md$/, ""),
  kind: "page",
  icon: null,
  cover: null,
  parent: null,
  project: null,
  tags: [],
  modified: 1,
  created: null,
  updated: null,
  excerpt: "",
  words: 0,
  props: {},
  locked: false,
  ...over,
});
const board = (path: string, title: string, modified: number, project: string | null = null): BoardInfo => ({ path, title, project, nodes: 3, modified });
const deck = (path: string, title: string, modified: number, project: string | null = null): DeckInfo => ({ path, title, project, slides: 4, modified, size: 10, problem: null });
const diagram = (path: string, title: string, modified: number): DiagramInfo => ({ path, title, project: null, pages: 1, modified, size: 10, preview: "fresh", problem: null });

const sources = (over: Partial<Sources> = {}): Sources => ({ notes: [], boards: [], decks: [], diagrams: [], openedAt: {}, ...over });
const all: Query = { ...NO_CHOICE, text: "" };
const paths = (src: Sources, query: Query = all, limit = 10) => pick(src, query, limit).items.map((i) => i.path);

describe("what the recent list picks", () => {
  it("puts what changed last first, and keeps ties in path order", () => {
    const notes = [note("library/a.md", { modified: 10 }), note("library/c.md", { modified: 30 }), note("library/b.md", { modified: 30 }), note("library/d.md", { modified: 20 })];
    expect(paths(sources({ notes }))).toEqual(["library/b.md", "library/c.md", "library/d.md", "library/a.md"]);
  });

  it("leaves out the page that is Home, which it stands on", () => {
    const notes = [note("library/home.md", { modified: 90, props: { home: true } }), note("library/a.md", { modified: 10 })];
    expect(paths(sources({ notes }))).toEqual(["library/a.md"]);
  });

  it("mixes pages, whiteboards, decks and diagrams by when they changed", () => {
    const src = sources({
      notes: [note("library/page.md", { modified: 10 })],
      boards: [board("library/b.canvas", "Plan", 40)],
      decks: [deck("library/d.deck", "Pitch", 30)],
      diagrams: [diagram("library/flow.drawio", "Flow", 20)],
    });
    const items = pick(src, all, 10).items;
    expect(items.map((i) => [i.type, i.title])).toEqual([
      ["board", "Plan"],
      ["deck", "Pitch"],
      ["diagram", "Flow"],
      ["page", "page"],
    ]);
    expect(items.every((i) => i.icon.length > 0)).toBe(true);
  });

  it("takes the time a thing was opened where that came later, and says which of the two it was", () => {
    const notes = [note("library/new.md", { modified: 90 }), note("library/old.md", { modified: 1 }), note("library/mid.md", { modified: 50 })];
    const src = sources({ notes, decks: [deck("library/talk.deck", "Talk", 5)], openedAt: { "library/old.md": 70, "library/gone.md": 99, "library/talk.deck": 60, "library/mid.md": 20 } });
    expect(pick(src, all, 10).items.map((i) => [i.path, i.at, i.opened])).toEqual([
      ["library/new.md", 90, false],
      ["library/old.md", 70, true],
      ["library/talk.deck", 60, true],
      ["library/mid.md", 50, false],
    ]);
  });

  it("shows only what was opened here, for who wants no others", () => {
    const notes = [note("library/new.md", { modified: 90 }), note("library/old.md", { modified: 1 })];
    expect(paths(sources({ notes, openedAt: { "library/old.md": 2 } }), { ...all, mine: true })).toEqual(["library/old.md"]);
  });

  it("leaves out what was left out, which is found again by its path", () => {
    const notes = [note("library/a.md", { modified: 3 }), note("library/b.md", { modified: 2 }), note("library/c.md", { modified: 1 })];
    const src = sources({ notes, boards: [board("library/x.canvas", "X", 9)] });
    const out = ["library/x.canvas", "library/gone.md", "library/b.md"];
    const found = pick(src, { ...all, out }, 10);
    expect(found.items.map((i) => i.path)).toEqual(["library/a.md", "library/c.md"]);
    expect(found.total).toBe(2);
    expect(leftOut(src, out).map((i) => i.title)).toEqual(["X", "b"]);
  });

  it("leaves out journal days, chats and templates, and counts a project page as a page", () => {
    const notes = [note("journal/2026/2026-10-07.md", { kind: "journal" }), note("chats/x.md", { kind: "chat" }), note("templates/page.md", { kind: "template" }), note("projects/trip/_project.md", { kind: "project", project: "trip" })];
    const items = pick(sources({ notes }), all, 10).items;
    expect(items.map((i) => [i.path, i.type])).toEqual([["projects/trip/_project.md", "page"]]);
  });

  it("tells pages, cards and captures apart, and each chip shows only its own", () => {
    const notes = [
      note("library/page.md", { modified: 1 }),
      note("inbox/quick.md", { kind: "card", modified: 2 }),
      note("inbox/clip.md", { kind: "card", tags: ["Capture"], modified: 3 }),
      note("library/hl.md", { kind: "highlight", modified: 4 }),
    ];
    const src = sources({ notes });
    expect(paths(src, { ...all, kinds: ["page"] })).toEqual(["library/page.md"]);
    expect(paths(src, { ...all, kinds: ["card"] })).toEqual(["library/hl.md", "inbox/quick.md"]);
    expect(paths(src, { ...all, kinds: ["capture"] })).toEqual(["inbox/clip.md"]);
    expect(countTypes(src)).toEqual({ page: 1, card: 2, capture: 1, board: 0, deck: 0, diagram: 0 });
  });

  it("narrows to boards, decks or diagrams", () => {
    const src = sources({ notes: [note("library/a.md")], boards: [board("library/b.canvas", "B", 1)], decks: [deck("library/d.deck", "D", 1)], diagrams: [diagram("library/f.drawio", "F", 1)] });
    expect(paths(src, { ...all, kinds: ["board"] })).toEqual(["library/b.canvas"]);
    expect(paths(src, { ...all, kinds: ["deck"] })).toEqual(["library/d.deck"]);
    expect(paths(src, { ...all, kinds: ["diagram", "deck"] })).toEqual(["library/d.deck", "library/f.drawio"]);
  });

  it("narrows to a project, or to what is in none", () => {
    const src = sources({
      notes: [note("projects/trip/pages/a.md", { project: "trip", modified: 3 }), note("projects/home/pages/b.md", { project: "home", modified: 2 }), note("library/c.md", { modified: 1 })],
      boards: [board("projects/trip/x.canvas", "X", 9, "trip")],
    });
    expect(paths(src, { ...all, projects: ["trip"] })).toEqual(["projects/trip/x.canvas", "projects/trip/pages/a.md"]);
    expect(paths(src, { ...all, projects: [NO_PROJECT] })).toEqual(["library/c.md"]);
    expect(paths(src, { ...all, projects: ["home", NO_PROJECT] })).toEqual(["projects/home/pages/b.md", "library/c.md"]);
  });

  it("narrows to tags, any of several, without regard to capitals", () => {
    const notes = [note("library/a.md", { tags: ["Work"], modified: 3 }), note("library/b.md", { tags: ["home"], modified: 2 }), note("library/c.md", { modified: 1 })];
    const src = sources({ notes, boards: [board("library/x.canvas", "X", 9)] });
    expect(paths(src, { ...all, tags: ["work"] })).toEqual(["library/a.md"]);
    expect(paths(src, { ...all, tags: ["work", "home"] })).toEqual(["library/a.md", "library/b.md"]);
  });

  it("narrows as you type: titles that start with the words, then ones with a word that does, then the rest", () => {
    const notes = [
      note("library/1.md", { title: "Budget for the trip", modified: 5 }),
      note("library/2.md", { title: "Trip to Rome", modified: 1 }),
      note("library/3.md", { title: "Roadtrip", modified: 9 }),
      note("library/4.md", { title: "Unrelated", modified: 99 }),
    ];
    const found = pick(sources({ notes }), { ...all, text: "  TRIP " }, 10);
    expect(found.items.map((i) => i.title)).toEqual(["Trip to Rome", "Budget for the trip", "Roadtrip"]);
    expect(found.total).toBe(3);
  });

  it("lets a better match come before a thing opened lately", () => {
    const notes = [note("library/a.md", { title: "Meeting notes", modified: 1 }), note("library/b.md", { title: "Notes", modified: 2 })];
    expect(paths(sources({ notes, openedAt: { "library/a.md": 9 } }), { ...all, text: "notes" })).toEqual(["library/b.md", "library/a.md"]);
  });

  it("says how many match in all, however few are shown", () => {
    const notes = Array.from({ length: 25 }, (_, i) => note(`library/n${i}.md`, { modified: i }));
    const found = pick(sources({ notes, openedAt: { "library/n3.md": 99 } }), all, 10);
    expect(found.items).toHaveLength(10);
    expect(found.total).toBe(25);
    expect(pick(sources({ notes }), { ...all, text: "nothing like it" }, 10)).toEqual({ items: [], total: 0 });
  });

  it("is quick on ten thousand notes", () => {
    const notes = Array.from({ length: 10_000 }, (_, i) => note(`library/note-${i}.md`, { title: `Note ${i} about things`, modified: i, tags: i % 50 === 0 ? ["capture"] : [] }));
    const src = sources({ notes, boards: Array.from({ length: 300 }, (_, i) => board(`library/b${i}.canvas`, `Board ${i}`, i)), openedAt: { "library/note-77.md": 20_000 } });
    pick(src, all, 10); // builds the notes' index once, as the sidebar already has
    // The best of three, so a busy machine does not fail it; a pass over the notes that
    // compares each with each other would take seconds, not a fraction of one.
    const time = (query: Query) => {
      let ms = Infinity;
      let found = pick(src, query, 10);
      for (let i = 0; i < 3; i++) {
        const start = performance.now();
        found = pick(src, query, 10);
        ms = Math.min(ms, performance.now() - start);
      }
      return { ms, found };
    };
    const plain = time(all);
    const typed = time({ ...all, text: "about" });
    const captures = time({ ...all, kinds: ["capture"] });
    expect(plain.found.items).toHaveLength(10);
    expect(typed.found.total).toBe(10_000);
    expect(captures.found.total).toBe(200);
    expect(Math.max(plain.ms, typed.ms, captures.ms)).toBeLessThan(250);
  });
});
