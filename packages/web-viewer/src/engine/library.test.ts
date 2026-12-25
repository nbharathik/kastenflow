import { afterEach, describe, expect, it, vi } from "vitest";

import { MemoryStore, type Change } from "../store/store";
import type { Entry } from "../github/client";
import { Library } from "./library";

afterEach(() => vi.restoreAllMocks());

describe("taking notes in", () => {
  it("keeps those that are read while others take long", async () => {
    const tables = new Map<string, Map<string, unknown>>();
    const store = new MemoryStore(tables);
    const write = store.write.bind(store);
    // The page is closed before the last of them is read.
    vi.spyOn(store, "write").mockImplementation((changes: readonly Change[]) => (changes.some(({ key }) => key === "c.md") ? Promise.reject(new Error("closed")) : write(changes)));
    let now = 0;
    vi.spyOn(performance, "now").mockImplementation(() => (now += 1000));
    const library = new Library(store);
    await expect(library.add(["a.md", "b.md", "c.md"].map((path) => ({ path, sha: path, text: "x" })))).rejects.toThrow("closed");
    const later = await new Library(new MemoryStore(tables)).open();
    expect(later.notes.map((note) => note.path).sort()).toEqual(["a.md", "b.md"]);
  });
});

it("asks for the vault's own maths commands, and for nothing else among the templates", async () => {
  const library = new Library(new MemoryStore());
  const entry = (path: string): Entry => ({ path, sha: path, size: 10 });
  const { wanted, files } = await library.setTree(["a.md", "templates/macros.tex", "templates/day.md", "templates/other.tex", "x/templates/macros.tex"].map(entry), "");
  expect(wanted.map(({ path }) => path).sort()).toEqual(["a.md", "templates/macros.tex"]);
  // It is there for the formulas; no list shows it.
  expect(files.map(({ path }) => path)).toEqual(["x/templates/macros.tex"]);
  await library.add([
    { path: "templates/macros.tex", sha: "templates/macros.tex", text: "\\newcommand{\\R}{\\mathbb{R}}" },
    { path: "a.md", sha: "a.md", text: "$\\R$" },
  ]);
  expect((await library.page("a.md"))?.maths).toBe("\\newcommand{\\R}{\\mathbb{R}}");
  expect((await library.open()).wanted).toEqual([]);
});

it("asks for the whole list again when an earlier version of the page left files out", async () => {
  const store = new MemoryStore();
  const first = new Library(store);
  await first.setTree([{ path: "a.md", sha: "a", size: 1 }], "seen");
  await first.add([{ path: "a.md", sha: "a", text: "x" }]);
  expect((await new Library(store).open()).etag).toBe("seen");
  await store.write([{ table: "state", key: "reading", value: 2 }]);
  const opened = await new Library(store).open();
  expect([opened.etag, opened.notes.length]).toEqual(["", 1]);
});
