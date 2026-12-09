// The graph's stamp of the notes is asked for at every change of the store: a list of notes already read is not read again.

import { describe, expect, it } from "vitest";

import type { NoteMeta } from "../../lib/vault/types";
import { notesStamp } from "./use-graph";

describe("the stamp of a list of notes", () => {
  it("says how many notes there are and the newest change, and reads a list only once", () => {
    let reads = 0;
    const note = (modified: number) => {
      const meta = { path: `a${modified}.md` } as NoteMeta;
      Object.defineProperty(meta, "modified", {
        get() {
          reads++;
          return modified;
        },
      });
      return meta;
    };
    const notes = [note(5), note(9), note(2)];
    expect(notesStamp(notes)).toBe("3:9");
    const first = reads;
    expect(first).toBeGreaterThan(0);
    for (let i = 0; i < 20; i++) expect(notesStamp(notes)).toBe("3:9");
    expect(reads).toBe(first);
    // Another list is its own: a note added or changed gives a new stamp.
    expect(notesStamp([...notes, note(12)])).toBe("4:12");
    expect(notesStamp([])).toBe("0:0");
  });
});
