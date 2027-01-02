// Where a drag lands, row by row: inside a page on the middle of its row, in
// order on its edges, at the top of the section or in the page it is in.

import { describe, expect, it } from "vitest";

import { pagesAtTop, studiosAtTop } from "../../features/workspace/sidebar-rows";
import type { NoteMeta } from "../../lib/vault/types";
import { keysAtTop, landing } from "./landing";
import { sideSections, type SideSection } from "./rows";

function note(path: string, title: string, extra: Partial<NoteMeta> = {}): NoteMeta {
  const parts = path.split("/");
  return {
    path, id: title.toLowerCase(), title, kind: path.endsWith("_project.md") ? "project" : path.includes("/cards/") ? "card" : "page", icon: null, cover: null, parent: null,
    project: parts[0] === "projects" ? parts[1]! : null, tags: [], modified: 0, created: null, updated: null, excerpt: "", words: 0, props: {}, locked: false, ...extra,
  };
}

const ALPHA = "projects/alpha/_project.md";
const BETA = "projects/beta/_project.md";
const OLD = "projects/old/_project.md";
const WEB = "projects/web/_project.md";
const SHOP = "projects/shop/_project.md";
const PLAN = "projects/alpha/pages/plan.md";
const DETAIL = "projects/alpha/pages/detail.md";
const IDEA = "projects/alpha/cards/idea.md";
const LOOSE = "library/loose.md";
const ZOO = "library/zoo.md";
const WORK = "Areas/work.md";

const NOTES = [
  note(ALPHA, "Alpha"), note(BETA, "Beta"), note(OLD, "Old", { props: { archived: true } }), note(SHOP, "Shop"), note(WEB, "Web"),
  note("projects/alpha/pages/notes.md", "Notes"), note(PLAN, "Plan"), note(DETAIL, "Detail", { parent: "plan" }), note(IDEA, "Idea"),
  note(LOOSE, "Loose"), note(ZOO, "Zoo"), note("library/cage.md", "Cage", { parent: "zoo" }), note(WORK, "Work"),
];
const STUDIOS = new Set(["web", "shop"]);
const PINS = ["beta"];
const PREFS = { projectOrder: [], pinnedProjects: PINS };
const FLOW = { path: "projects/alpha/flow.drawio", title: "Flow", project: "alpha" };

/** Everything open: Beta (pinned), Alpha, Loose, Zoo at the top. */
const SECTIONS = sideSections({
  sections: ["Favourites", "Pages", "Studios", "Folders"], folded: [], notes: NOTES, current: undefined, favourites: [ALPHA, LOOSE], pinned: [BETA], recent: [], showCards: false,
  pages: pagesAtTop(NOTES, STUDIOS, PREFS), studios: studiosAtTop(NOTES, STUDIOS, PREFS), files: [{ kind: "diagrams", icon: "diagram", noun: "diagram", files: [FLOW] }],
  match: null, isOpen: () => true, limit: () => 15, archivedOpen: new Set(["Pages"]),
});
const section = (id: string): SideSection => SECTIONS.find((s) => s.id === id)!;
const rowOf = (title: string, id = "Pages") => section(id).rows.find((r) => r.title === title)!;

const [UPPER, MIDDLE, LOWER] = [0.1, 0.5, 0.9];
/** Lets `paths` go on the row with this title, or on the section itself for null. */
const on = (title: string | null, fraction: number, paths: string[] | null, id = "Pages") => landing(NOTES, section(id), title === null ? null : rowOf(title, id), fraction, paths, PINS);
/** Where the line stands. */
const line = (title: string, after = false) => ({ row: rowOf(title).id, after });

it("knows the order of the rows at the top, the pinned one first", () => {
  expect(keysAtTop(section("Pages"))).toEqual(["beta", "alpha", LOOSE, ZOO]);
  expect(keysAtTop(section("Studios"))).toEqual(["shop", "web"]);
  expect(keysAtTop(section("Favourites"))).toEqual([]);
});

describe("on the edge of a row at the top", () => {
  it("puts one page or project there in order, whichever it is", () => {
    expect(on("Alpha", UPPER, [ZOO])).toEqual({ kind: "top", ...line("Alpha"), others: ["beta", "alpha", LOOSE], to: 1 });
    expect(on("Loose", LOWER, [ALPHA])).toEqual({ kind: "top", ...line("Zoo"), others: ["beta", LOOSE, ZOO], to: 2 });
  });

  it("takes what is in a page out of it, to that place", () => {
    expect(on("Loose", UPPER, [PLAN])).toEqual({ kind: "top", ...line("Loose"), others: ["beta", "alpha", LOOSE, ZOO], to: 2 });
  });

  it("shows the line under all that is open in the last row", () => {
    expect(on("Zoo", LOWER, [LOOSE])).toEqual({ kind: "top", ...line("Cage", true), others: ["beta", "alpha", ZOO], to: 3 });
  });

  it("keeps it among the pinned ones, or among the rest", () => {
    expect(on("Beta", UPPER, [ZOO])).toMatchObject({ kind: "top", ...line("Alpha"), to: 1 });
    // The pinned one has only its own place.
    expect(on("Zoo", LOWER, [BETA])).toBeNull();
  });

  it("does nothing where it stands already", () => {
    expect(on("Beta", LOWER, [ALPHA])).toBeNull();
    expect(on("Alpha", UPPER, [ALPHA])).toBeNull();
    expect(on("Loose", UPPER, [ALPHA])).toBeNull();
  });

  it("means the row itself for what has no place at the top: a quick note, several, or something of another window", () => {
    const into = { kind: "move", on: rowOf("Beta").id, project: "beta", unnest: true };
    expect(on("Beta", UPPER, [IDEA])).toEqual(into);
    expect(on("Beta", UPPER, [LOOSE, ZOO])).toEqual(into);
    expect(on("Beta", UPPER, null)).toEqual(into);
  });
});

describe("on the middle of a row", () => {
  it("goes inside, whatever it is", () => {
    expect(on("Alpha", MIDDLE, [LOOSE])).toEqual({ kind: "move", on: rowOf("Alpha").id, project: "alpha", unnest: true });
    expect(on("Alpha", MIDDLE, [BETA])).toEqual({ kind: "move", on: rowOf("Alpha").id, project: "alpha", unnest: true });
    expect(on("Loose", MIDDLE, [ALPHA])).toEqual({ kind: "into", row: rowOf("Loose").id, path: LOOSE });
    expect(on("Loose", MIDDLE, null)).toEqual({ kind: "into", row: rowOf("Loose").id, path: LOOSE });
  });

  it("does nothing for what is there already, and takes a sub-page out to its project", () => {
    expect(on("Alpha", MIDDLE, [PLAN])).toBeNull();
    expect(on("Alpha", MIDDLE, [DETAIL])).toEqual({ kind: "move", on: rowOf("Alpha").id, project: "alpha", unnest: true });
  });

  it("says why a page does not go inside itself", () => {
    expect(on("Plan", MIDDLE, [ALPHA])).toMatchObject({ kind: "refuse" });
    expect(on("Cage", MIDDLE, [ZOO])).toMatchObject({ kind: "refuse" });
  });
});

describe("on what a page or project lists", () => {
  it("puts pages in order on their edges, also one from elsewhere", () => {
    expect(on("Notes", UPPER, [PLAN])).toEqual({ kind: "beside", ...line("Notes"), target: "projects/alpha/pages/notes.md", holder: null });
    expect(on("Plan", LOWER, [ZOO])).toEqual({ kind: "beside", ...line("Plan", true), target: PLAN, holder: ALPHA });
  });

  it("means the project on its files, and leaves a sub-page there in its page", () => {
    expect(on("Flow", MIDDLE, [ZOO])).toEqual({ kind: "move", on: rowOf("Alpha").id, project: "alpha", unnest: false });
    expect(on("Flow", MIDDLE, [DETAIL])).toBeNull();
  });
});

describe("elsewhere", () => {
  it("takes what is in a page to the top on the header and the space under the rows", () => {
    expect(on(null, MIDDLE, [PLAN])).toEqual({ kind: "move", on: "head:Pages", project: null, unnest: true });
    expect(on(null, MIDDLE, [WORK])).toEqual({ kind: "move", on: "head:Pages", project: null, unnest: true });
    expect(on(null, MIDDLE, [LOOSE])).toBeNull();
    expect(on(null, MIDDLE, [PLAN], "Folders")).toBeNull();
  });

  it("only goes inside what stands under Favourites, as there is no order of theirs to change", () => {
    for (const fraction of [UPPER, MIDDLE, LOWER]) expect(on("Loose", fraction, [ZOO], "Favourites")).toEqual({ kind: "into", row: rowOf("Loose", "Favourites").id, path: LOOSE });
  });

  it("leaves an archived project where it stands", () => {
    for (const title of ["Alpha", "Loose", "Plan", null]) expect(on(title, MIDDLE, [OLD])).toBeNull();
    expect(on("Alpha", UPPER, [OLD])).toBeNull();
  });

  it("puts a Studio in order among the Studios, and takes pages into one", () => {
    expect(on("Shop", 0.3, [WEB], "Studios")).toMatchObject({ kind: "top", row: rowOf("Shop", "Studios").id, after: false, others: ["shop"], to: 0 });
    expect(on("Shop", 0.7, [WEB], "Studios")).toBeNull();
    expect(on(null, MIDDLE, [WEB], "Studios")).toBeNull();
    expect(on("Web", MIDDLE, [LOOSE], "Studios")).toEqual({ kind: "move", on: rowOf("Web", "Studios").id, project: "web", unnest: true });
  });
});
