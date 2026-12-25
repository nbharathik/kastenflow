import { describe, expect, it } from "vitest";

import { matchTree } from "../../features/workspace/sidebar-rows";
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
const NOTES = [ALPHA, note("projects/alpha/pages/Plan.md"), note("library/Loose.md"), note("library/Inside.md", { parent: "library/Loose.md" }), note("Areas/Work.md", { kind: "page" })];
const FLOW = { path: "projects/alpha/login.drawio", title: "Login flow", project: "alpha" };

function input(over: Partial<TreeInput> = {}): TreeInput {
  return {
    sections: ["Favourites", "Projects", "Pages", "Folders", "Studios"],
    folded: [],
    notes: NOTES,
    current: undefined,
    favourites: [],
    pinnedPages: [],
    pinnedProjects: [],
    recent: [],
    showCards: false,
    projects: { active: [ALPHA], archived: [] },
    studios: null,
    files: [{ kind: "diagrams", icon: "diagram", noun: "diagram", files: [FLOW] }],
    match: null,
    isOpen: (_key, auto) => auto,
    limit: () => 15,
    archivedOpen: new Set(),
    naming: false,
    ...over,
  };
}
const drawn = (over?: Partial<TreeInput>) => sideSections(input(over)).map((s) => [s.id, ...s.rows.map((r) => "  ".repeat(r.depth) + r.title)]);

describe("the rows of the sidebar's tree", () => {
  it("shows each section's own, without those that have nothing", () => {
    expect(drawn()).toEqual([["Projects", "Alpha"], ["Pages", "Loose"], ["Folders", "Areas"]]);
  });

  it("opens a project to its views, its pages and its files, and lists a starred file whichever project it is in", () => {
    const withViews = { ...ALPHA, props: { overview: ['{"name":"Papers","type":"table","scope":"project"}'] } };
    const sections = sideSections(input({ favourites: [FLOW.path], isOpen: (key) => key === ALPHA.path, projects: { active: [withViews], archived: [] } }));
    expect(sections[0]!.rows.map((r) => [r.kind, r.title])).toEqual([["file", "Login flow"]]);
    expect(sections[1]!.rows.map((r) => r.title)).toEqual(["Alpha", "Papers", "Plan", "Login flow"]);
    // The same file in two sections is two rows.
    const ids = sections.flatMap((s) => s.rows.map((r) => r.id));
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("cuts a long list of files too, and keeps the open one in sight", () => {
    const files = Array.from({ length: 20 }, (_, i) => ({ path: `projects/alpha/${i}.drawio`, title: `Diagram ${i}`, project: "alpha" }));
    const rows = drawn({ isOpen: () => true, current: files[18]!.path, files: [{ kind: "diagrams", icon: "diagram", noun: "diagram", files }] })[0]!;
    expect(rows.filter((t) => t.includes("Diagram"))).toHaveLength(16);
    expect(rows).toContain("  Diagram 18");
    expect(rows.at(-1)).toBe("  Show 5 more of 20");
  });

  it("lists the last five pages under Recent, as plain rows", () => {
    const recent = ["library/Loose.md", "library/gone.md", ALPHA.path];
    expect(drawn({ sections: ["Recent"], recent, isOpen: () => true })).toEqual([["Recent", "Loose", "Alpha"]]);
  });

  it("leaves only the sections with something that matches what is typed", () => {
    expect(drawn({ match: matchTree(NOTES, "inside", []) })).toEqual([["Pages", "Loose", "  Inside"]]);
  });

  it("keeps the rows that did not change, so that only the others are drawn again", () => {
    const was = sideSections(input({ isOpen: () => true }));
    expect(sideSections(input({ isOpen: () => true }), was)).toBe(was);
    const now = sideSections(input({ isOpen: () => true, current: "library/Inside.md" }), was);
    expect(now[0]).toBe(was[0]);
    expect(now[1]!.rows[0]).toBe(was[1]!.rows[0]);
    expect(now[1]!.rows[1]!.active).toBe(true);
  });
});

describe("which sections the sidebar shows", () => {
  const usual = { sidebarSections: null, sidebarOff: null };
  it("has all but Recent to begin with, and keeps what a person turned off and moved", () => {
    expect(shownSections(usual)).toEqual(["Favourites", "Projects", "Studios", "Pages", "Folders"]);
    expect(shownSections({ ...usual, sidebarOff: switchSection(null, "Recent", true) })).toContain("Recent");
    const from = arrangedSections(null).findIndex((s) => s.id === "Pages");
    expect(shownSections({ sidebarSections: moveSection(null, from, 0), sidebarOff: switchSection(null, "Studios", false) })).toEqual(["Pages", "Favourites", "Projects", "Folders"]);
  });

  it("ignores names it does not know, and still lists a section it was not told of", () => {
    expect(shownSections({ sidebarSections: ["Pages", "Dreams"], sidebarOff: ["Dreams", "Recent"] })).toEqual(expect.arrayContaining(["Pages", "Projects", "Folders", "Favourites", "Studios"]));
  });
});
