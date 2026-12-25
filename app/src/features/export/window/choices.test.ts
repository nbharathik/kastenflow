import { describe, expect, it } from "vitest";

import { MemoryVault } from "../../workspace/preview/memory-vault";
import { choicesOf, pagesFrom, usualPaper, written } from "./choices";

describe("what is chosen", () => {
  it("starts on the paper of the place", () => {
    expect(["en-US", "fr-CA", "es-MX", "da-DK", "en", ""].map((l) => usualPaper(l))).toEqual(["letter", "letter", "letter", "a4", "a4", "a4"]);
  });

  it("keeps what was chosen, and takes the usual for what it does not know", () => {
    expect(choicesOf(null, "da")).toEqual({ format: "pdf", theme: "light", paper: "a4", comments: false, facts: true });
    expect(choicesOf({ format: "rtf", theme: 3, paper: "letter", comments: true, facts: false }, "da")).toEqual({ format: "pdf", theme: "light", paper: "letter", comments: true, facts: false });
  });

  it("never writes a dark Word file", () => {
    const dark = choicesOf({ theme: "dark" });
    expect(written(dark).theme).toBe("dark");
    expect(written({ ...dark, format: "word" }).theme).toBe("light");
  });
});

describe("which pages go in", () => {
  const vault = new MemoryVault({
    "projects/trip/_project.md": "---\nid: p\ntitle: Trip\ntype: project\n---\n",
    "projects/trip/pages/plan.md": "---\nid: a\ntitle: Plan\n---\n",
    "projects/trip/pages/day.md": "---\nid: b\ntitle: Day one\nparent: a\n---\n",
    "projects/trip/pages/food.md": "---\nid: c\ntitle: Food\nparent: b\n---\n",
    "library/alone.md": "---\nid: d\ntitle: Alone\n---\n",
  });

  it("offers the page, what is below it and its project", async () => {
    const pages = pagesFrom(await vault.list(), "projects/trip/pages/plan.md");
    expect(pages.map((p) => [p.scope, p.title, p.list.length])).toEqual([
      ["page", "Plan", 1],
      ["below", "Plan", 3],
      ["project", "Trip", 4],
    ]);
    expect(pages[1]!.list.map((p) => p.depth)).toEqual([0, 1, 2]);
  });

  it("offers nothing that holds the same, and no sub-pages beside a whole project", async () => {
    const notes = await vault.list();
    expect(pagesFrom(notes, "library/alone.md").map((p) => p.scope)).toEqual(["page"]);
    expect(pagesFrom(notes, "projects/trip/_project.md").map((p) => p.scope)).toEqual(["page", "project"]);
    expect(pagesFrom(notes, "gone.md")).toEqual([]);
  });
});
