import { expect, test } from "vitest";

import type { CheckedPlan, PlanChange } from "../../lib/vault/plan-types";
import type { NoteMeta } from "../../lib/vault/types";
import { factsOf, groupsOf, lacks, REFUSED, ticked, trashOf, viewOf, want, wantFrom, wordsOf } from "./model";
import { treesOf } from "./trees";

const page = (name: string, parent: string | null = null, more: Partial<NoteMeta> = {}): NoteMeta => ({
  path: `projects/trip/pages/${name.toLowerCase()}.md`, id: name.toLowerCase(), title: name, kind: "page", icon: null, cover: null, parent, project: "trip", tags: [],
  modified: 0, created: null, updated: null, excerpt: "", words: 0, props: {}, locked: false, ...more,
});
const at = (name: string) => `projects/trip/pages/${name}.md`;
const notes = [page("Trip", null, { kind: "project", path: "projects/trip/_project.md" }), page("Budget"), page("Budget2"), page("Hotels"), page("Rome", "hotels"), page("Empty"), page("Inside", "empty")];

const plan = (changes: PlanChange[], stands: Partial<CheckedPlan["stands"][number]>[] = []): CheckedPlan => ({
  plan: { project: "trip", changes, seen: {} },
  stands: changes.map((change, i) => ({ id: change.id, refused: null, needs: change.needs ?? [], changed: [], ...stands[i] })),
  locked: 2,
  hidden: 1,
});
const chain = viewOf(
  plan([
    { id: "a", why: "", do: "new_page", title: "Places" },
    { id: "b", why: "", do: "nest", path: at("hotels"), parent: "new:a", needs: ["a"] },
    { id: "c", why: "", do: "tag", path: at("hotels"), add: ["place"], needs: ["b"] },
    { id: "d", why: "", do: "merge", into: at("budget"), from: [at("budget2")] },
    { id: "e", why: "", do: "trash", path: at("empty") },
  ]),
  notes,
);
const all = new Set(chain.able);

test("unticking a change takes along all that needs it, and says why", () => {
  const without = want(chain, all, ["a"], false);
  expect(ticked(chain, without)).toEqual(["d", "e"]);
  expect(lacks(chain, "b", new Set(["d", "e"]))).toBe("Needs “New page: Places”");
  expect(lacks(chain, "d", new Set())).toBeNull();
  // Ticked again, what it took along is back.
  expect(ticked(chain, want(chain, without, ["a"], true))).toEqual(chain.able);
});

test("ticking a change ticks what it needs, all the way", () => {
  expect(ticked(chain, want(chain, new Set(), ["c"], true))).toEqual(["a", "b", "c"]);
  expect(ticked(chain, wantFrom(chain, all, chain.able, ["a", "b", "c", "e"]))).toEqual(["a", "b", "c", "e"]);
});

test("what is refused, changed since, or needs one of those stands last and is never ticked", () => {
  const view = viewOf(
    plan(
      [
        { id: "a", why: "", do: "new_page", title: "" },
        { id: "b", why: "", do: "nest", path: at("hotels"), parent: "new:a" },
        { id: "c", why: "", do: "rename", path: at("budget"), title: "Money" },
        { id: "d", why: "", do: "rename", path: at("rome"), title: "Roma" },
      ],
      [{ refused: "A page needs a title" }, { needs: ["a"] }, { changed: [at("budget")] }],
    ),
    notes,
  );
  expect(view.able).toEqual(["d"]);
  expect(view.refused.get("b")).toContain("cannot be made");
  expect(view.refused.get("c")).toBe("“Budget” changed since the plan was made");
  expect(groupsOf(view).at(-1)).toEqual({ id: REFUSED, name: "Cannot be made", items: ["a", "b", "c"] });
  expect(ticked(view, want(view, new Set(), ["a", "b", "c", "d"], true))).toEqual(["d"]);
});

test("the words, the facts and the trash", () => {
  expect(wordsOf(chain.byId.get("d")!, chain)).toBe("Budget2 → Budget");
  expect(factsOf(chain, 4)).toBe("5 changes, 4 ticked. 2 locked pages and 1 page kept from AI left alone.");
  expect(trashOf(chain, chain.able, notes)).toEqual([at("budget2"), at("empty"), at("inside")]);
  expect(trashOf(chain, ["a"], notes)).toEqual([]);
});

test("the tree after shows only what is ticked", () => {
  const { now, after } = treesOf(chain, chain.able, notes);
  expect(now.map((row) => [row.title, row.depth, row.mark])).toEqual([
    ["Budget", 0, null], ["Budget2", 0, "trash"], ["Empty", 0, "trash"], ["Inside", 1, "trash"], ["Hotels", 0, "moved"], ["Rome", 1, null],
  ]);
  expect(after.map((row) => [row.title, row.depth, row.mark])).toEqual([["Budget", 0, "in"], ["Places", 0, "new"], ["Hotels", 1, "moved"], ["Rome", 2, null]]);
  expect(treesOf(chain, [], notes).after.map((row) => row.title)).toEqual(now.map((row) => row.title));
});

test("a page that leaves the project takes its sub-pages, and a sub-page saved from the trash stays", () => {
  const view = viewOf(
    plan([
      { id: "a", why: "", do: "move", path: at("hotels"), project: null },
      { id: "b", why: "", do: "nest", path: at("inside"), parent: at("budget") },
      { id: "c", why: "", do: "trash", path: at("empty") },
    ]),
    notes,
  );
  expect(treesOf(view, view.able, notes).after.map((row) => row.title)).toEqual(["Budget", "Inside", "Budget2"]);
  expect(trashOf(view, view.able, notes)).toEqual([at("empty")]);
});
