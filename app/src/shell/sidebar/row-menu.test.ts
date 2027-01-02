// What the ••• of a page and of a project offer: the same for both, as they
// are one thing, and only what does something where the row stands.

import { beforeEach, describe, expect, it } from "vitest";

import { usePrefs } from "../../features/workspace/prefs";
import { useWorkspace } from "../../features/workspace/store";
import type { NoteMeta } from "../../lib/vault/types";
import { rowMenu, type MenuAround } from "./row-menu";
import type { SideRow } from "./rows";

function note(path: string, title: string, kind: NoteMeta["kind"] = "page", extra: Partial<NoteMeta> = {}): NoteMeta {
  const parts = path.split("/");
  return {
    path, id: title.toLowerCase(), title, kind, icon: null, cover: null, parent: null, project: parts[0] === "projects" ? parts[1]! : null,
    tags: [], modified: 0, created: null, updated: null, excerpt: "", words: 0, props: {}, locked: false, ...extra,
  };
}

const ALPHA = note("projects/alpha/_project.md", "Alpha", "project");
const BETA = note("projects/beta/_project.md", "Beta", "project");
const NESTED = note("projects/nested/_project.md", "Nested", "project", { parent: "loose" });
const OLD = note("projects/old/_project.md", "Old", "project", { props: { archived: true } });
const PLAN = note("projects/alpha/pages/plan.md", "Plan");
const NOTES = note("projects/alpha/pages/notes.md", "Notes");
const LOOSE = note("library/loose.md", "Loose");
const DAY = note("journal/2026/2026-09-24.md", "Thursday", "journal");

const TOP = ["beta", "alpha", LOOSE.path];
const AROUND: MenuAround = { picked: false, picking: false, top: TOP, pick: () => {}, rename: () => {} };
const row = (of: NoteMeta, depth = 0, section: SideRow["section"] = "Pages"): SideRow => ({
  id: `${section}|${of.path}`, section, kind: "note", title: of.title, icon: null, depth, parent: null, path: of.path, fold: null, open: false,
  active: false, holds: false, note: of, pinned: false, quiet: false, extra: null, list: null,
});
/** The names of what the row offers, lists that open included. */
const offers = (of: NoteMeta, depth = 0, section: SideRow["section"] = "Pages") =>
  rowMenu(row(of, depth, section), AROUND).flatMap((entry) => (entry === "divider" ? [] : "foot" in entry ? entry.foot.map((item) => item.label) : "label" in entry ? [entry.label] : []));
const ORDER = ["Pin to the top", "Unpin from the top", "Move up", "Move down", "Move to…", "Archive project", "Unarchive project"];
const placing = (...args: Parameters<typeof offers>) => offers(...args).filter((label) => ORDER.includes(label!));

beforeEach(() => {
  localStorage.clear();
  usePrefs.setState({ projectOrder: [], pinnedPages: [], pinnedProjects: ["beta"], favourites: [] });
  useWorkspace.setState({ client: null, notes: [ALPHA, BETA, NESTED, OLD, PLAN, NOTES, LOOSE, DAY] });
});

describe("the menu of a page and of a project", () => {
  it("pins, orders and moves both at the top, in the group they are in", () => {
    expect(placing(LOOSE)).toEqual(["Pin to the top", "Move up", "Move to…"]);
    expect(placing(ALPHA)).toEqual(["Pin to the top", "Move down", "Move to…", "Archive project"]);
    // The one that is pinned has no other beside it.
    expect(placing(BETA)).toEqual(["Unpin from the top", "Move to…", "Archive project"]);
  });

  it("orders what is in a page among those beside it", () => {
    expect(placing(NOTES, 1)).toEqual(["Pin to the top", "Move down", "Move to…"]);
    expect(placing(PLAN, 1)).toEqual(["Pin to the top", "Move up", "Move to…"]);
  });

  it("takes either out of the page it is in", () => {
    expect(offers(NESTED, 1)).toContain("Take out of “Loose”");
    expect(offers(PLAN, 1)).toContain("Take out of “Alpha”");
    expect(offers(LOOSE).filter((label) => label?.startsWith("Take out"))).toEqual([]);
  });

  it("keeps an archived project where it is, and a day in its journal", () => {
    expect(placing(OLD, 1)).toEqual(["Unarchive project"]);
    expect(placing(DAY, 0, "Recent")).toEqual([]);
    expect(offers(DAY, 0, "Recent")).not.toContain("Rename");
  });

  it("archives a project from the tree only, not from a list it stands in beside that", () => {
    for (const section of ["Favourites", "Recent"] as const) expect(placing(ALPHA, 0, section)).not.toContain("Archive project");
  });
});
