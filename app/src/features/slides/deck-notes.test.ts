import { beforeEach, describe, expect, it, vi } from "vitest";

import type { NoteMeta } from "../../lib/vault/types";
import { useWorkspace } from "../workspace/store";
import { DECK_NOTES_TAG, ensureDeckNotes, findDeckNotes, notesTitle } from "./deck-notes";

const page = (id: string, title: string): NoteMeta => ({ id, path: `${id}.md`, title, tags: [DECK_NOTES_TAG] }) as unknown as NoteMeta;

beforeEach(() => {
  localStorage.clear();
  useWorkspace.setState({ notes: [] } as never);
});

describe("finding a deck's notes", () => {
  it("does not hand one deck the notes page that another deck already keeps, whatever the titles", async () => {
    const made = page("n1", notesTitle("Untitled presentation"));
    const create = vi.fn(() => Promise.resolve({ meta: made }));
    useWorkspace.setState({ notes: [], create } as never);
    await ensureDeckNotes("projects/a/one.slides", "Untitled presentation");
    useWorkspace.setState({ notes: [made] } as never);
    expect(findDeckNotes("projects/a/one.slides", "Untitled presentation", [made])).toBe(made);
    expect(findDeckNotes("projects/a/two.slides", "Untitled presentation", [made])).toBeNull();
  });

  it("finds a page an agent made, tagged and titled after the deck, when no deck keeps it", () => {
    const made = page("n2", notesTitle("Plan"));
    expect(findDeckNotes("projects/a/plan.slides", "Plan", [made])).toBe(made);
  });
});

describe("making a deck's notes", () => {
  it("makes one page when asked twice before the first is made", async () => {
    const made = page("n3", notesTitle("Plan"));
    const create = vi.fn(() => new Promise((resolve) => setTimeout(() => resolve({ meta: made }), 5)));
    useWorkspace.setState({ notes: [], create } as never);
    const [a, b] = await Promise.all([ensureDeckNotes("projects/a/plan.slides", "Plan"), ensureDeckNotes("projects/a/plan.slides", "Plan")]);
    expect(create).toHaveBeenCalledTimes(1);
    expect(a).toBe(made);
    expect(b).toBe(made);
  });
});
