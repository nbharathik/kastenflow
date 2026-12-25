import { expect, it } from "vitest";

import type { NoteMeta, Problem } from "../../lib/vault/types";
import { kindWords, missingTitle, stillThere } from "./problems";

const link = (to: string): Problem => ({ kind: "unresolved-link", path: "library/a.md", detail: `[[${to}]] points to no note` });
const page = (title: string, path: string) => ({ title, path }) as NoteMeta;

it("names the page a broken link leads to, and nothing for other problems", () => {
  expect(missingTitle(link("Reading plan#Week 1"))).toBe("Reading plan");
  expect(missingTitle({ kind: "deck", path: null, detail: "[[x]] points to no note" })).toBeNull();
});

it("leaves out a broken link once its page is there, and has it back when the page goes", () => {
  const problems = [link("Reading plan"), link("reading plan"), link("Other"), { kind: "git", path: null, detail: "damaged" }];
  expect(stillThere(problems, [page("Reading plan", "library/reading-plan.md")]).map((p) => p.detail)).toEqual(["[[Other]] points to no note", "damaged"]);
  expect(stillThere(problems, [])).toHaveLength(4);
  // The same link twice in one page.
  expect(stillThere([link("Other"), link("Other")], [])).toHaveLength(1);
});

it("says every kind in words", () => {
  expect(kindWords("unresolved-link")).toBe("Broken link");
  expect(kindWords("something-new")).toBe("Other");
});
