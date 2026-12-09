import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { MemoryVault } from "./preview/memory-vault";
import { SETTLE_MS, settleStats, useNoteStats } from "./note-stats";
import { useWorkspace } from "./store";
import { noteAt } from "./tree";

const PATH = "library/plan.md";

beforeEach(async () => {
  vi.useFakeTimers();
  await useWorkspace.getState().connect({ client: new MemoryVault({ [PATH]: "---\ntitle: Plan\n---\nMine.\n" }) });
});
afterEach(() => {
  vi.useRealTimers();
  useWorkspace.setState({ client: null });
});

describe("a save's counts", () => {
  it("leave the list as it is, show in the stats at once and reach the list when typing pauses", () => {
    const list = useWorkspace.getState().notes;
    const meta = noteAt(list, PATH)!;
    useWorkspace.getState().noteChanged({ ...meta, words: 9, excerpt: "Mine, and more", modified: meta.modified + 5 });
    expect(useWorkspace.getState().notes).toBe(list);
    expect(useNoteStats.getState().of[PATH]?.words).toBe(9);

    vi.advanceTimersByTime(SETTLE_MS - 1);
    expect(useWorkspace.getState().notes).toBe(list);
    useWorkspace.getState().noteChanged({ ...meta, words: 12, excerpt: "Mine, and more again", modified: meta.modified + 8 });
    vi.advanceTimersByTime(SETTLE_MS - 1);
    expect(useWorkspace.getState().notes).toBe(list);

    vi.advanceTimersByTime(1);
    const settled = noteAt(useWorkspace.getState().notes, PATH)!;
    expect(useWorkspace.getState().notes).not.toBe(list);
    expect([settled.words, settled.excerpt, settled.modified]).toEqual([12, "Mine, and more again", meta.modified + 8]);
    expect(useNoteStats.getState().of).toEqual({});
  });

  it("reach the list at once when the person goes to another place, a tab, a pane or back, not up to 2 s later", () => {
    const list = useWorkspace.getState().notes;
    const meta = noteAt(list, PATH)!;
    useWorkspace.getState().noteChanged({ ...meta, words: 21, modified: meta.modified + 5 });
    expect(useWorkspace.getState().notes).toBe(list);
    useWorkspace.getState().openPath(PATH);
    expect(noteAt(useWorkspace.getState().notes, PATH)?.words).toBe(21);
    expect(useNoteStats.getState().of).toEqual({});
    // Going back is a change of place too.
    useWorkspace.getState().noteChanged({ ...meta, words: 22, modified: meta.modified + 9 });
    useWorkspace.getState().goBack();
    expect(noteAt(useWorkspace.getState().notes, PATH)?.words).toBe(22);
  });

  it("do not wait when the title changes with them", () => {
    const meta = noteAt(useWorkspace.getState().notes, PATH)!;
    useWorkspace.getState().noteChanged({ ...meta, words: 3 });
    useWorkspace.getState().noteChanged({ ...meta, words: 4, title: "Plan B" });
    expect(noteAt(useWorkspace.getState().notes, PATH)).toMatchObject({ title: "Plan B", words: 4 });
    expect(useNoteStats.getState().of).toEqual({});
  });
});

describe("a save's counts, after the page is gone", () => {
  it("do not bring a trashed page back into the list", async () => {
    const meta = noteAt(useWorkspace.getState().notes, PATH)!;
    useWorkspace.getState().noteChanged({ ...meta, words: 9, modified: meta.modified + 5 });
    await useWorkspace.getState().trash(PATH, true);
    expect(noteAt(useWorkspace.getState().notes, PATH)).toBeUndefined();
    vi.advanceTimersByTime(SETTLE_MS);
    settleStats();
    expect(useWorkspace.getState().notes.filter((n) => n.path === PATH)).toHaveLength(0);
    expect(useNoteStats.getState().of).toEqual({});
  });

  it("do not leave a page at its old path after a rename", async () => {
    const meta = noteAt(useWorkspace.getState().notes, PATH)!;
    useWorkspace.getState().noteChanged({ ...meta, words: 9, modified: meta.modified + 5 });
    await useWorkspace.getState().rename(PATH, "Renamed plan");
    vi.advanceTimersByTime(SETTLE_MS);
    settleStats();
    const notes = useWorkspace.getState().notes;
    expect(notes.filter((n) => n.title === "Renamed plan")).toHaveLength(1);
    expect(notes.filter((n) => n.path === PATH)).toHaveLength(0);
  });

  it("still reach a page that is in the list", () => {
    const meta = noteAt(useWorkspace.getState().notes, PATH)!;
    useWorkspace.getState().noteChanged({ ...meta, words: 31, modified: meta.modified + 5 });
    vi.advanceTimersByTime(SETTLE_MS);
    expect(noteAt(useWorkspace.getState().notes, PATH)?.words).toBe(31);
  });
});
