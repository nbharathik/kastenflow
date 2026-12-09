import { describe, expect, it } from "vitest";

import type { NoteMeta } from "../../lib/vault/types";
import { leftBehind } from "./store-notes";

const note = (path: string, title: string) => ({ path, title }) as NoteMeta;

describe("leftBehind", () => {
  const notes = [note("a.md", "Alpha"), note("b.md", "Beta"), note("c.md", "Gamma"), note("d.md", "Delta"), note("e.md", "Epsilon")];

  it("says nothing when every link was rewritten", () => {
    expect(leftBehind(undefined, notes)).toBe("");
    expect(leftBehind([], notes)).toBe("");
  });

  it("names the notes that still point at the old place", () => {
    expect(leftBehind(["b.md"], notes)).toContain("“Beta”");
    expect(leftBehind(["b.md"], notes)).toContain("still points at the old place");
    const many = leftBehind(["a.md", "b.md", "c.md", "d.md", "e.md"], notes);
    expect(many).toContain("“Alpha”, “Beta”, “Gamma” and 2 more");
    expect(many).toContain("still point at the old place");
  });
});
