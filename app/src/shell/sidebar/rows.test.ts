import { describe, expect, it } from "vitest";

import { matchTree, pagesAtTop } from "../../features/workspace/sidebar-rows";
import type { NoteMeta } from "../../lib/vault/types";
import { sideSections, type TreeInput } from "./rows";
import { arrangedSections, moveSection, shownSections, switchSection } from "./sections";

function note(path: string, extra: Partial<NoteMeta> = {}): NoteMeta {
  const parts = path.split("/");
  const project = parts[0] === "projects" ? parts[1]! : null;
  return {
    path, id: path, title: parts.at(-1)!.replace(/\.md$/, ""), kind: path.endsWith("_project.md") ? "project" : "page", icon: null, cover: null, parent: null, project,
    tags: [], modified: 0, created: null, updated: null, excerpt: "", words: 0, props: {}, locked: false, ...extra,
  };
}

const ALPHA = note("projects/alpha/_project.md", { title: "Alpha" });
const LOOSE = note("library/Loose.md");
const NOTES = [ALPHA, note("projects/alpha/pages/Plan.md"), LOOSE, note("library/Inside.md", { parent: "library/Loose.md" }), note("Areas/Work.md", { kind: "page" })];
const FLOW = { path: "projects/alpha/login.drawio", title: "Login flow", project: "alpha" };

function input(over: Partial<TreeInput> = {}): TreeInput {
  return {
    sections: ["Favourites", "Pages", "Folders", "Studios"],
    folded: [],
    notes: NOTES,
    current: undefined,
    favourites: [],
    pinned: [],
    recent: [],
    showCards: false,
    pages: { kept: [ALPHA], rest: [LOOSE], archived: [] },
    studios: null,
    files: [{ kind: "diagrams", icon: "diagram", noun: "diagram", files: [FLOW] }],
    match: null,
    isOpen: () => false,
    limit: () => 15,
    archivedOpen: new Set(),
    ...over,
  };
}
const drawn = (over?: Partial<TreeInput>) => sideSections(input(over)).map((s) => [s.id, ...s.rows.map((r) => "  ".repeat(r.depth) + r.title)]);

describe("the rows of the sidebar's tree", () => {
  it("shows each section's own, without those that have nothing", () => {
    expect(drawn()).toEqual([["Pages", "Alpha", "Loose"], ["Folders", "Areas"]]);
  });

  it("has projects and pages under one heading, the archived ones apart at its end, and cuts the pages alone", () => {
    const pages = Array.from({ length: 4 }, (_, i) => note(`library/Page ${i + 1}.md`));
    const old = note("projects/old/_project.md", { title: "Old", props: { archived: true } });
    const lists = { pages: { kept: [ALPHA], rest: pages, archived: [old] }, notes: [ALPHA, old, ...pages], files: [] };
    expect(drawn({ ...lists, limit: () => 2 })).toEqual([["Pages", "Alpha", "Page 1", "Page 2", "Show 2 more of 5", "Archived (1)"]]);
    const open = sideSections(input({ ...lists, archivedOpen: new Set(["Pages"]) }))[0]!.rows;
    expect(open.slice(-2).map((r) => [r.kind, r.title, r.depth, r.quiet])).toEqual([["archived", "Archived (1)", 0, true], ["note", "Old", 1, true]]);
  });

  it("gives no arrow to a page or a project with nothing inside, even where it was left open", () => {
    const rows = sideSections(input({ notes: [ALPHA, LOOSE], files: [], isOpen: () => true }))[0]!.rows;
    expect(rows.map((r) => [r.title, r.fold, r.open])).toEqual([["Alpha", null, false], ["Loose", null, false]]);
  });

  it("marks a pinned page and a pinned project the same way, wherever they stand", () => {
    const rows = sideSections(input({ pinned: [ALPHA.path, NOTES[1]!.path], isOpen: () => true }))[0]!.rows;
    expect(rows.filter((r) => r.pinned).map((r) => r.title)).toEqual(["Alpha", "Plan"]);
  });

  it("opens a project to its views, its pages and its files, and lists a starred file whichever project it is in", () => {
    const withViews = { ...ALPHA, props: { overview: ['{"name":"Papers","type":"table","scope":"project"}'] } };
    const sections = sideSections(input({ favourites: [FLOW.path], isOpen: (key) => key === ALPHA.path, pages: { kept: [withViews], rest: [], archived: [] } }));
    expect(sections[0]!.rows.map((r) => [r.kind, r.title])).toEqual([["file", "Login flow"]]);
    expect(sections[1]!.rows.map((r) => r.title)).toEqual(["Alpha", "Papers", "Plan", "Login flow"]);
    // The same file in two sections is two rows.
    const ids = sections.flatMap((s) => s.rows.map((r) => r.id));
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("cuts a long list of files too", () => {
    const files = Array.from({ length: 20 }, (_, i) => ({ path: `projects/alpha/${i}.drawio`, title: `Diagram ${i}`, project: "alpha" }));
    const rows = drawn({ isOpen: () => true, files: [{ kind: "diagrams", icon: "diagram", noun: "diagram", files }] })[0]!;
    expect(rows.filter((t) => t.includes("Diagram"))).toHaveLength(15);
    expect(rows).toContain("  Show 5 more of 20");
  });

  it("has the same rows whatever is open, and marks the innermost one on show that it lies in", () => {
    const marked = (current: string, over: Partial<TreeInput> = {}) => sideSections(input({ current, ...over })).flatMap((s) => s.rows.filter((r) => r.active || r.holds).map((r) => `${r.title}${r.active ? "" : " …"}`));
    const PLAN = NOTES[1]!.path;
    const cases: [string, string[], string[]][] = [
      // What is open, the mark while all is folded, and with every row open.
      [PLAN, ["Alpha …"], ["Plan"]],
      [FLOW.path, ["Alpha …"], ["Login flow"]],
      ["library/Inside.md", ["Loose …"], ["Inside"]],
      ["Areas/Work.md", ["Areas …"], ["Work"]],
      [ALPHA.path, ["Alpha"], ["Alpha"]],
    ];
    for (const [current, folded, open] of cases) {
      expect(drawn({ current })).toEqual(drawn());
      expect(drawn({ current, isOpen: () => true })).toEqual(drawn({ isOpen: () => true }));
      expect(marked(current)).toEqual(folded);
      expect(marked(current, { isOpen: () => true })).toEqual(open);
    }
    // Below the rows a long list shows, and in the folded group of the archived ones.
    expect(marked(PLAN, { isOpen: () => true, limit: () => 0 })).toEqual(["Alpha …"]);
    expect(marked(PLAN, { pages: { kept: [], rest: [LOOSE], archived: [ALPHA] } })).toEqual(["Archived (1) …"]);
  });

  it("lists the last five pages under Recent, as plain rows", () => {
    const recent = ["library/Loose.md", "library/gone.md", ALPHA.path];
    expect(drawn({ sections: ["Recent"], recent, isOpen: () => true })).toEqual([["Recent", "Loose", "Alpha"]]);
  });

  it("names the page that is Home neither among the pages nor under Recent", () => {
    const notes = NOTES.map((n) => (n.path === "library/Loose.md" ? { ...n, props: { home: true } } : n));
    const pages = pagesAtTop(notes, new Set(), { projectOrder: [], pinnedProjects: [] });
    expect(drawn({ notes, pages, sections: ["Pages", "Recent"], recent: ["library/Loose.md", ALPHA.path] })).toEqual([["Pages", "Alpha", "Inside"], ["Recent", "Alpha"]]);
  });

  it("leaves only the sections with something that matches what is typed", () => {
    expect(drawn({ match: matchTree(NOTES, "inside", []) })).toEqual([["Pages", "Loose", "  Inside"]]);
  });

  it("keeps the rows that did not change, so that only the others are drawn again", () => {
    const was = sideSections(input({ isOpen: () => true }));
    expect(sideSections(input({ isOpen: () => true }), was)).toBe(was);
    const now = sideSections(input({ isOpen: () => true, current: "library/Inside.md" }), was);
    expect(now[1]).toBe(was[1]);
    const changed = now[0]!.rows.filter((r, i) => r !== was[0]!.rows[i]);
    expect(changed.map((r) => [r.title, r.active])).toEqual([["Inside", true]]);
  });
});

describe("which sections the sidebar shows", () => {
  const usual = { sidebarSections: null, sidebarOff: null };
  it("has all but Recent to begin with, and keeps what a person turned off and moved", () => {
    expect(shownSections(usual)).toEqual(["Favourites", "Pages", "Studios", "Folders"]);
    expect(shownSections({ ...usual, sidebarOff: switchSection(null, "Recent", true) })).toContain("Recent");
    const from = arrangedSections(null).findIndex((s) => s.id === "Pages");
    expect(shownSections({ sidebarSections: moveSection(null, from, 0), sidebarOff: switchSection(null, "Studios", false) })).toEqual(["Pages", "Favourites", "Folders"]);
  });

  it("ignores names it does not know, and still lists a section it was not told of", () => {
    expect(shownSections({ sidebarSections: ["Pages", "Dreams"], sidebarOff: ["Dreams", "Recent"] })).toEqual(expect.arrayContaining(["Pages", "Folders", "Favourites", "Studios"]));
  });
});
