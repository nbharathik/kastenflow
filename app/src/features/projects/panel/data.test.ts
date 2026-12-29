import { describe, expect, it } from "vitest";

import type { CommitInfo, DiagramInfo, NoteMeta, TaskRow } from "../../../lib/vault/types";
import { homeProp, PROJECT_DEFAULT, projectHome } from "../home";
import { partsOf } from "../project-data";
import { PANEL_DEFAULT, panelProp, panelSections, pinnedNotes, pinsOf } from "./choice";
import { comingOf, findIn, linesOf, progressOf } from "./data";
import { dropAt } from "./PageTree";
import { changedIn, since, whoIn } from "./use-activity";

function note(path: string, fields: Partial<NoteMeta> = {}): NoteMeta {
  const project = /^projects\/([^/]+)\//.exec(path)?.[1] ?? null;
  const kind = path.endsWith("_project.md") ? "project" : path.includes("/cards/") ? "card" : "page";
  return { path, id: null, title: path.slice(path.lastIndexOf("/") + 1, -3), kind, icon: null, cover: null, parent: null, project, tags: [], modified: 1, created: null, updated: null, excerpt: "", words: 0, props: {}, locked: false, ...fields };
}
const row = (path: string, line: number, done: boolean, due: string | null, text = "Do it"): TaskRow => ({ path, line, done, due, text, title: "T", icon: null, at: null }) as unknown as TaskRow;

const PROJECT = note("projects/p/_project.md", { id: "P", title: "P" });
const task = (name: string, props: Record<string, unknown>) => note(`projects/p/pages/${name}.md`, { tags: ["task"], props });
// A Wednesday; the week ends on Sunday the 4th.
const TODAY = "2026-09-30";

describe("how far a project is", () => {
  it("counts its task notes and its to-do lines, and what is late or due this week among those left", () => {
    const notes = [PROJECT, task("a", { status: "Done", due: "2026-09-01" }), task("b", { due: "2026-09-29" }), task("c", { due: "2026-10-04" }), task("d", { due: "2026-10-05" }), note("projects/q/pages/x.md", { tags: ["task"] })];
    const rows = [row("projects/p/pages/a.md", 1, true, null), row("projects/p/pages/a.md", 2, false, TODAY)];
    expect(progressOf(notes, rows, "p", TODAY)).toEqual({ done: 2, left: 4, overdue: 1, week: 2 });
  });

  it("lists the days ahead, the soonest first, without what is done or past", () => {
    const notes = [PROJECT, task("late", { due: "2026-09-01" }), task("soon", { deadline: "2026-10-02" }), task("done", { status: "Done", due: "2026-10-03" }), note("projects/p/pages/trip.md", { props: { start: "2026-09-20", end: "2026-10-09" } })];
    const coming = comingOf(notes, [row("projects/p/pages/a.md", 2, false, "2026-10-01")], [], "p", TODAY);
    expect(coming.map((c) => [c.title, c.day, c.what])).toEqual([
      ["Do it", "2026-10-01", null],
      ["soon", "2026-10-02", "deadline"],
      ["trip", "2026-10-09", "ends"],
    ]);
  });
});

describe("the page tree", () => {
  const top = note("projects/p/pages/zeta.md", { id: "Z" });
  const first = note("projects/p/pages/one.md", { id: "1", parent: "Z" });
  const second = note("projects/p/pages/two.md", { id: "2", parent: "Z" });
  const other = note("projects/p/pages/alpha.md", { id: "A" });
  const notes = [PROJECT, top, first, second, other, note("projects/p/cards/card.md")];

  it("has the pages by title, and the pages inside those that are open", () => {
    expect(linesOf(notes, PROJECT, () => false).map((l) => [l.note.title, l.inside])).toEqual([["alpha", 0], ["zeta", 2]]);
    expect(linesOf(notes, PROJECT, () => true).map((l) => [l.note.title, l.depth, l.parent])).toEqual([
      ["alpha", 0, null],
      ["zeta", 0, null],
      ["one", 1, top.path],
      ["two", 1, top.path],
    ]);
  });

  it("takes a dragged page inside another, and beside one in the same page", () => {
    expect(dropAt(notes, first.path, second, 0.1)).toBe("before");
    expect(dropAt(notes, first.path, second, 0.9)).toBe("after");
    expect(dropAt(notes, first.path, second, 0.5)).toBe("into");
    expect(dropAt(notes, first.path, other, 0.1)).toBe("into");
    // Not where it is already, nor into itself or what it holds.
    expect(dropAt(notes, first.path, top, 0.5)).toBeNull();
    expect(dropAt(notes, top.path, first, 0.5)).toBeNull();
    expect(dropAt(notes, top.path, top, 0.5)).toBeNull();
  });
});

describe("finding in a project", () => {
  const notes = [PROJECT, note("projects/p/pages/Harbour plan.md"), note("projects/p/pages/The harbour.md"), note("projects/p/cards/thought.md"), note("projects/q/pages/Harbour.md")];
  const diagram = { path: "projects/p/diagrams/harbour.drawio", title: "harbour map", project: "p", modified: 5 } as DiagramInfo;
  const parts = partsOf(notes, [], PROJECT, [], [diagram]);

  it("puts names that start with the words first, then other names, then pages whose text has them, all of this project", () => {
    const hits = ["projects/q/pages/Harbour.md", "projects/p/cards/thought.md", "projects/p/pages/The harbour.md"].map((path) => ({ path, title: "", icon: null, snippet: "by the harbour", score: 1 }));
    expect(findIn(parts, hits, "p", "harbour").map((f) => [f.title, f.kind, f.around])).toEqual([
      ["Harbour plan", "Page", null],
      ["harbour map", "Diagram", null],
      ["The harbour", "Page", null],
      ["thought", "Card", "by the harbour"],
    ]);
    expect(findIn(parts, hits, "p", "  ")).toEqual([]);
  });

  it("has the project's diagrams among its parts", () => {
    expect(parts.diagrams).toEqual([diagram]);
    expect(parts.edited).toBe(5);
  });
});

describe("what changed", () => {
  const commit = (time: number, agent: string | null) => ({ time, agent: agent !== null, author: agent ?? "Someone" }) as CommitInfo;

  it("looks back to the last review, or a week without one", () => {
    expect(since({ last_review: "2026-09-20" }, TODAY)).toEqual({ day: "2026-09-20", reviewed: true });
    expect(since({}, TODAY)).toEqual({ day: "2026-09-23", reviewed: false });
  });

  it("lists what was saved since, the newest first, and leaves out what was not", () => {
    const at = (day: string) => new Date(`${day}T12:00:00`).getTime();
    const parts = partsOf([PROJECT, note("projects/p/pages/old.md", { modified: at("2026-09-19") }), note("projects/p/pages/new.md", { modified: at("2026-09-21") }), note("projects/p/pages/newer.md", { modified: at("2026-09-22") })], [], PROJECT);
    expect(changedIn(parts, "2026-09-20").map((c) => c.title)).toEqual(["newer", "new"]);
  });

  it("says you, an agent by its name, or both", () => {
    expect(whoIn([commit(5, null)], 1)).toBe("You");
    expect(whoIn([commit(5, "agent:claude"), commit(4, null), commit(3, "agent:claude")], 1)).toBe("You, claude");
    expect(whoIn([commit(5, null), commit(1, "agent:claude")], 2)).toBe("You");
    expect(whoIn([commit(1, null)], 2)).toBeNull();
  });
});

describe("what the page and the panel show", () => {
  it("are two choices: the usual one of each is not kept in the project page", () => {
    expect(panelSections({})).toEqual(PANEL_DEFAULT);
    expect(panelProp(PANEL_DEFAULT)).toBeNull();
    expect(panelSections({ home: ["todo"], panel_sections: ["tree", "gone", "todo"] })).toEqual(["tree", "todo"]);
    expect(projectHome({ home: ["todo"], panel_sections: ["tree"] }).sections).toEqual(["todo"]);
  });

  it("keep a home as it was saved before the panel's sections came", () => {
    expect(projectHome({}).sections).toEqual(["summary", "capture", "pages", "boards", "todo", "recent"]);
    expect(homeProp({ shown: true, sections: [...PROJECT_DEFAULT] })).toBeNull();
    const saved = ["kanban", "summary", "decks", "cards"];
    expect(homeProp(projectHome({ home: saved }))).toEqual(saved);
    expect(projectHome({ home: false }).shown).toBe(false);
  });

  it("find pinned pages by id, or by path until a page has one, and keep the pin of one that is away", () => {
    const a = note("projects/p/pages/a.md", { id: "A" });
    const b = note("projects/p/pages/b.md");
    const props = { pinned_pages: [b.path, "A", "gone", "A", 3] };
    expect(pinsOf(props)).toEqual([b.path, "A", "gone"]);
    expect(pinnedNotes([a, b], { props })).toEqual([b, a]);
    expect(pinsOf({ pinned_pages: true })).toEqual([]);
  });
});
