// Drafts made into pages are remembered so a tab that shows one goes on as the same view, but not without end: each holds the page's text.

import { describe, expect, it } from "vitest";

import type { NoteFile } from "../../lib/vault/types";
import { MOST_MADE, draftFile, madeOf, markMade, newDraft, nowAt, placeKey } from "./drafts";

const made = (path: string): NoteFile => ({ ...draftFile(newDraft({ kind: "page", title: path })), hash: "h" }) as NoteFile;

describe("drafts that became pages", () => {
  it("are found by the draft's place, and the page's place says which draft it was", () => {
    const draft = newDraft({ kind: "page", title: "One" });
    const note = { ...draftFile(draft), meta: { ...draftFile(draft).meta, path: "library/one.md" } };
    markMade(draft, note);
    expect(madeOf(draft)).toBe(note);
    expect(nowAt(draft)).toBe("library/one.md");
    expect(placeKey("library/one.md")).toBe(draft);
  });

  it("are not kept without end: the oldest go first", () => {
    const first = newDraft({ kind: "page", title: "First" });
    markMade(first, { ...made("first"), meta: { ...made("first").meta, path: "library/first.md" } });
    for (let i = 0; i < MOST_MADE; i++) {
      const draft = newDraft({ kind: "page", title: `n${i}` });
      markMade(draft, { ...made(`n${i}`), meta: { ...made(`n${i}`).meta, path: `library/n${i}.md` } });
    }
    expect(madeOf(first)).toBeUndefined();
    expect(placeKey("library/first.md")).toBe("library/first.md");
    expect(nowAt(first)).toBe(first);
  });
});
