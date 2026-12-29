import { expect, it } from "vitest";

import { ownPlace, pathsOf } from "./own-window";

it("a window's address names a page, a whiteboard or a deck, and nothing else", () => {
  expect(ownPlace("?window=projects%2Fa%2FPlan.md")).toEqual({ view: "page", path: "projects/a/Plan.md" });
  expect(ownPlace("?window=x.deck")?.view).toBe("slides");
  expect(ownPlace("?window=x.html")).toBeNull();
  expect(ownPlace("")).toBeNull();
});

it("finds the files a save was about in what it was given and answered", () => {
  expect(pathsOf(["a.md", "text"], { note: { meta: { path: "b.md" } }, moves: [["c.md", "d.md"]] })).toEqual(["a.md", "b.md", "c.md", "d.md"]);
  expect(pathsOf(["a.md", "hash"], { note: { meta: { path: "a.md" } }, page: { path: "b.md" }, relinked: ["c.md"] })).toEqual(["a.md", "b.md", "c.md"]);
  expect(pathsOf(["a.md", ["b.md"]], { note: { meta: { path: "a.md" } }, trashed: [".trash/1/b.md"], relinked: [] })).toEqual(["a.md", "b.md"]);
  expect(pathsOf([{ any: 1 }], undefined)).toEqual([]);
});
