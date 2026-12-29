import { beforeEach, describe, expect, it } from "vitest";

import type { ListedTask } from "../../../dashboard/task-rows";
import { taskKeys } from "../../tasks/model";
import { DAY, NOW, projectNote, summary, TODAY } from "../test-support";
import { arrange, focusCounts, grouped } from "./arrange";
import { fixedDays, proposalsIn } from "./dates";
import { itemOf, needing, partsOf, type ProjectItem } from "./item";
import { fitting, forgetShown, keepItems, keptItems } from "./kept";
import { holdOrder } from "./use-held-order";

const keys = taskKeys(null);
const none = partsOf([], [], [], keys);
const item = (folder: string, over: Parameters<typeof summary>[1] = {}, more: Partial<ProjectItem> = {}): ProjectItem => ({ ...itemOf(summary(folder, over), null, none, TODAY, NOW), ...more });
const ALL = { status: "all", archived: false, focus: null, text: "" } as const;
const MINE = { projectOrder: [], pinnedProjects: [] };
const folders = (list: readonly ProjectItem[]) => list.map((i) => i.folder);

describe("the order while the hand is in it", () => {
  const there = (id: string) => id !== "gone";
  it("stays, without what is gone, and what is new comes at the end of its group", () => {
    const was = [{ id: "g", items: ["a", "gone", "b"] }, { id: "h", items: ["c"] }];
    expect(holdOrder(was, [{ id: "g", items: ["new", "b", "a"] }, { id: "h", items: ["c"] }], there)).toEqual([{ id: "g", items: ["a", "b", "new"] }, { id: "h", items: ["c"] }]);
  });
  it("lists nothing twice when one changes its group", () => {
    expect(holdOrder([{ id: "g", items: ["a", "b"] }], [{ id: "g", items: ["b"] }, { id: "h", items: ["a"] }], there)).toEqual([{ id: "g", items: ["a", "b"] }]);
  });
});

describe("what is shown", () => {
  const list = [item("beta", {}, { due: "2026-11-01", tags: ["Thesis"] }), item("alpha", {}, { tags: ["thesis"] }), item("cedar", {}, { due: "2026-10-20" })];
  it("is the person's own order, unless another is asked for; those without a deadline come last", () => {
    expect(folders(arrange(list, ALL, "manual", { projectOrder: ["cedar", "beta"], pinnedProjects: ["alpha"] }, NOW))).toEqual(["alpha", "cedar", "beta"]);
    expect(folders(arrange(list, ALL, "deadline", MINE, NOW))).toEqual(["cedar", "beta", "alpha"]);
  });
  it("is found by its tags too, and stands under a tag however it is written", () => {
    expect(folders(arrange(list, { ...ALL, text: "THESIS" }, "name", MINE, NOW))).toEqual(["alpha", "beta"]);
    expect(grouped(list, [], "tag", false).map((g) => [g.name, folders(g.items)])).toEqual([["#Thesis", ["beta", "alpha"]], ["No tag", ["cedar"]]]);
  });
  it("is as many as its count says", () => {
    const some = [...list, item("old", { archived: true }), item("late", { tasks: { open: 1, done: 0, overdue: 1 } }), item("quiet", { latest: { modified: NOW - 40 * DAY, path: "p", title: "t", kind: "page" } })];
    const counts = focusCounts(some, NOW);
    for (const focus of ["need", "overdue", "review", "stale"] as const) expect(arrange(some, { ...ALL, focus }, "name", MINE, NOW)).toHaveLength(counts[focus]);
  });
});

describe("the fixed days and the proposals of a project", () => {
  const page = (name: string, over: object) => projectNote("a", name, { path: `projects/a/${name}.md`, kind: "page", ...over });
  it("are its dated pages from today on, the nearest first, never a to-do nor its own deadline", () => {
    const notes = [projectNote("a", "A", { props: { due: TODAY } }), page("Buy", { tags: ["task"], props: { due: TODAY } }), page("Past", { props: { date: "2026-10-01" } }), page("Talk", { props: { date: "2026-10-20" } }), page("Trip", { props: { start: "2026-10-25", end: "2026-10-28" } })];
    expect(fixedDays(notes, [], TODAY).get("a")).toEqual({ title: "Talk", day: "2026-10-20", path: "projects/a/Talk.md" });
  });
  it("count what is proposed for its pages", () => {
    const to = (path: string) => ({ target: { path, title: "" } }) as never;
    expect([...proposalsIn([to("projects/a/x.md"), to("projects/a/y.md"), to("pages/z.md"), { target: null } as never])]).toEqual([["a", 2]]);
  });
});

describe("what was shown last time", () => {
  beforeEach(() => {
    localStorage.clear();
    forgetShown();
  });
  it("is kept for each vault apart, with its days counted from today", () => {
    keepItems("one", [item("a", {}, { due: "2026-10-12" })]);
    expect(keptItems("two", TODAY, NOW)).toBeNull();
    expect(keptItems("one", TODAY, NOW)![0]!.need?.text).toBe("Due in 1 day");
    expect(keptItems("one", "2026-10-14", NOW)![0]!.need?.text).toBe("Deadline passed 2 days ago");
  });
  it("is passed by when it is damaged", () => {
    for (const raw of ["{", "[]", '{"one":{"items":[{"folder":1}]}}', '{"one":4}']) {
      localStorage.setItem("kasten.projects-page", raw);
      expect(keptItems("one", TODAY, NOW)).toBeNull();
    }
  });
  it("stays small", () => {
    const list = Array.from({ length: 50 }, (_, i) => item(`p${i}`));
    expect(JSON.stringify(fitting(list, 10_000)).length).toBeLessThanOrEqual(10_001);
  });
});

it("works out 200 projects over 10,000 notes well within a second", () => {
  const notes = Array.from({ length: 10_000 }, (_, i) => projectNote(`p${i % 200}`, `N${i}`, { path: `projects/p${i % 200}/n${i}.md`, kind: "page", modified: i, tags: i % 10 === 0 ? ["task"] : [], props: i % 10 === 0 ? { status: "Todo" } : {} }));
  const lines = Array.from({ length: 5000 }, (_, i) => ({ path: `projects/p${i % 200}/n${i}.md`, title: "N", line: i, text: `T${i}`, done: false, due: null }) as unknown as ListedTask);
  const began = performance.now();
  const parts = { ...partsOf(notes, lines, [], keys), fixed: fixedDays(notes, [], TODAY) };
  const items = Array.from({ length: 200 }, (_, i) => itemOf(summary(`p${i}`), null, parts, TODAY, NOW));
  const shown = grouped(arrange(items, ALL, "manual", MINE, NOW), [], "status", false);
  needing(items);
  const took = performance.now() - began;
  expect(shown[0]!.items).toHaveLength(200);
  expect(items[0]!.recent.length).toBeLessThanOrEqual(12);
  // Generous: a busy machine is not a failure, a square of the notes is.
  expect(took).toBeLessThan(1000);
});
