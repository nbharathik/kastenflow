import { afterEach, describe, expect, it, vi } from "vitest";

import { MemoryStore, type Change } from "../store/store";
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
