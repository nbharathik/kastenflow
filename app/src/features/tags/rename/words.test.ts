import { expect, it } from "vitest";

import type { TagRename } from "../../../lib/vault/types";
import { doneWords, planLines } from "./words";

const plan = (over: Partial<TagRename> = {}): TagRename => ({ from: "film", to: "cinema", merging: false, notes: 1, templates: 0, pages: 0, boards: [], collections: [], projects: [], smartPages: [], automations: [], database: null, properties: [], views: [], differs: [], commit: null, ...over });

it("says what follows a tag's new name, and only what does", () => {
  expect(planLines(plan())).toEqual(["1 note carries the tag"]);
  expect(planLines(plan({ notes: 12, templates: 1, database: "tags/cinema.yaml", collections: ["Films", "A", "B", "C"] }))).toEqual([
    "12 notes carry the tag, and 1 template",
    "Its database, with its properties and views, goes along",
    "The collections Films, A, B and 1 more",
  ]);
});

it("says what two tags bring together", () => {
  const lines = planLines(plan({ merging: true, notes: 2, properties: ["year"], views: ["All 2"], differs: ["rating"] }));
  expect(lines).toContain("#cinema is a tag already, so the two become one");
  expect(lines).toContain("#cinema gets the property year");
  expect(lines.at(-1)).toContain("Both have rating, as different types");
  expect(doneWords(plan({ merging: true, notes: 2 }))).toBe("Merged #film into #cinema in 2 notes");
});
