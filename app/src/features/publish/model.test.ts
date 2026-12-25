import { describe, expect, it } from "vitest";

import { canUpdate, changeOf, goingAway, isRepoName, sinceWords, takenBackWords } from "./model";
import type { PublishedNow, PublishedPage } from "./types";

const page = (path: string, more: Partial<PublishedPage> = {}): PublishedPage => ({ path, id: null, title: path, slug: path, mark: "1", ...more });
const item = (more: Partial<PublishedNow> = {}): PublishedNow => ({
  id: "i", kind: "page", path: "a.md", title: "A", slug: "a", subpages: false, skip: [], listed: false, pages: [page("a.md")], pictures: [], at: "2026-10-01T10:00:00Z",
  changed: 0, added: 0, gone: 0, missing: false, locked: false, ...more,
});

describe("what goes out again", () => {
  it("a page is followed by its id, wherever it was moved to", () => {
    const was = item({ pages: [page("a.md", { id: "1" })] });
    expect(changeOf(page("b.md", { id: "1", title: "a.md", slug: "a.md" }), was)).toBe("same");
    expect(changeOf(page("a.md", { id: "1", mark: "2" }), was)).toBe("changed");
    expect(changeOf(page("a.md", { id: "2" }), was)).toBe("new");
    expect(changeOf(page("a.md"), undefined)).toBe("new");
  });

  it("names the pages that leave the web", () => {
    expect(goingAway([page("a.md")], item({ pages: [page("a.md"), page("b.md")] })).map((p) => p.path)).toEqual(["b.md"]);
  });
});

describe("what changed since", () => {
  it("says it in words, and offers Update only where there is something to send", () => {
    expect([sinceWords(item()), canUpdate(item())]).toEqual(["", false]);
    expect([sinceWords(item({ changed: 1 })), canUpdate(item({ changed: 1 }))]).toEqual(["Changed since", true]);
    expect(sinceWords(item({ kind: "project", pages: [page("a"), page("b")], changed: 2, added: 1 }))).toBe("2 pages changed, 1 new");
    for (const stuck of [item({ missing: true, changed: 1 }), item({ locked: true, changed: 1 })]) expect(canUpdate(stuck)).toBe(false);
  });
});

it("a public repository keeps what was in it, and taking back says so", () => {
  expect(takenBackWords(true)).toContain("public");
  expect(takenBackWords(true)).toContain("delete the repository");
  expect(takenBackWords(false)).not.toContain("public");
});

it("only owner/name is a repository", () => {
  for (const good of ["ada/pages", "a-b/c.d_e"]) expect(isRepoName(good)).toBe(true);
  for (const bad of ["pages", "a/b/c", "https://github.com/a/b", "a/ b", "/"]) expect(isRepoName(bad)).toBe(false);
});
