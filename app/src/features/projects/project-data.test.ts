import { describe, expect, it } from "vitest";

import type { BoardInfo, DeckInfo, NoteMeta, TaskRow } from "../../lib/vault/types";
import { inFolder, partsOf, sharedParts, todoCounts } from "./project-data";

function note(path: string, fields: Partial<NoteMeta> = {}): NoteMeta {
  const project = /^projects\/([^/]+)\//.exec(path)?.[1] ?? null;
  const kind = path.endsWith("_project.md") ? "project" : path.includes("/cards/") ? "card" : "page";
  return { path, id: null, title: path.slice(path.lastIndexOf("/") + 1, -3), kind, icon: null, cover: null, parent: null, project, tags: [], modified: 1, created: null, updated: null, excerpt: "", words: 0, props: {}, locked: false, ...fields };
}

const PROJECT = note("projects/p/_project.md", { title: "P", modified: 5 });
const NOTES = [
  PROJECT,
  note("projects/p/pages/zeta.md", { id: "Z", modified: 10 }),
  note("projects/p/pages/alpha.md", { modified: 20 }),
  note("projects/p/pages/child.md", { parent: "Z", modified: 30 }),
  note("projects/p/cards/idea.md", { modified: 40 }),
  note("projects/q/pages/other.md", { modified: 50 }),
  note("library/loose.md", { modified: 60 }),
];
const BOARDS: BoardInfo[] = [
  { path: "projects/p/boards/map.canvas", title: "Map", project: "p", nodes: 3, modified: 70 },
  { path: "library/elsewhere.canvas", title: "Elsewhere", project: null, nodes: 0, modified: 80 },
];

describe("a project's parts", () => {
  it("gathers the project's pages, cards and boards, newest first", () => {
    const parts = partsOf(NOTES, BOARDS, PROJECT);
    expect(parts.recent.map((n) => n.title)).toEqual(["idea", "child", "alpha", "zeta"]);
    expect(parts.pages).toHaveLength(3);
    expect(parts.cards.map((n) => n.title)).toEqual(["idea"]);
    expect(parts.top.map((t) => [t.note.title, t.children])).toEqual([
      ["alpha", 0],
      ["zeta", 1],
    ]);
    expect(parts.boards.map((b) => b.title)).toEqual(["Map"]);
    expect(parts.edited).toBe(70);
  });

  it("prepares the parts once for the six cards of one home, again when a list changes", () => {
    const none: DeckInfo[] = [];
    const first = sharedParts(NOTES, BOARDS, PROJECT, none);
    for (let card = 0; card < 5; card++) expect(sharedParts(NOTES, BOARDS, PROJECT, none)).toBe(first);
    const changed = [...NOTES, note("projects/p/pages/new.md", { modified: 90 })];
    expect(sharedParts(changed, BOARDS, PROJECT, none)).not.toBe(first);
    expect(sharedParts(changed, BOARDS, PROJECT, none).pages).toHaveLength(4);
  });

  it("keeps the parts of two homes open at once (split panes), each prepared once", () => {
    const other = note("projects/q/_project.md", { title: "Q", modified: 6 });
    const all = [...NOTES, other];
    const none: DeckInfo[] = [];
    const p = sharedParts(all, BOARDS, PROJECT, none);
    const q = sharedParts(all, BOARDS, other, none);
    expect(q).not.toBe(p);
    for (let draw = 0; draw < 4; draw++) {
      expect(sharedParts(all, BOARDS, PROJECT, none)).toBe(p);
      expect(sharedParts(all, BOARDS, other, none)).toBe(q);
    }
  });

  it("finds when a project last changed however many notes it holds", () => {
    const base = note("projects/p/cards/c.md", { modified: 1 });
    // More than a call can take as arguments (`Math.max(...list)` throws a RangeError here).
    const huge: NoteMeta[] = [PROJECT];
    for (let i = 0; i < 300_000; i++) huge.push({ ...base, path: `projects/p/cards/c${i}.md`, modified: i });
    expect(partsOf(huge, [], PROJECT).edited).toBe(299_999);
  }, 30_000);

  it("stays quick on thousands of notes, six cards or not", () => {
    const many: NoteMeta[] = [PROJECT];
    for (let i = 0; i < 10_000; i++) {
      const parent = i % 10 === 0 ? { id: `I${i}` } : { parent: `I${i - (i % 10)}` };
      many.push(note(`projects/${i % 50 === 0 ? "p" : `x${i % 40}`}/pages/n${i}.md`, { ...parent, modified: i }));
    }
    const start = performance.now();
    const none: DeckInfo[] = [];
    for (let card = 0; card < 6; card++) sharedParts(many, BOARDS, PROJECT, none);
    // Generous for a loaded CI machine; the work runs once, not six times.
    expect(performance.now() - start).toBeLessThan(1500);
    expect(sharedParts(many, BOARDS, PROJECT, none).pages.length).toBe(200);
  });

  it("counts the project's to-dos", () => {
    const row = (path: string, done: boolean): TaskRow => ({ path, title: "", icon: null, line: 0, done, text: "x", due: null });
    const rows = [row("projects/p/_project.md", false), row("projects/p/pages/a.md", true), row("projects/pp/pages/b.md", false), row("library/c.md", false)];
    const mine = rows.filter(inFolder("p"));
    expect(mine).toHaveLength(2);
    expect(todoCounts(mine)).toEqual({ open: 1, done: 1 });
  });
});
