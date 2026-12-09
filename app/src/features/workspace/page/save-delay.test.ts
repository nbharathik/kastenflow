// How long a page waits after the last key before it writes: a save takes about 20 ms, so the wait is
// the only part of "typed, then saved" that can be cut. What is written never changes.

import { describe, expect, it, vi } from "vitest";

import { MemoryVault } from "../preview/memory-vault";
import { PageSession, SAVE_DELAY_MS, type SessionEvents } from "./page-session";

const PAGE = "---\nid: 01K5Y2WE1C0MEPAGE000000001\ntitle: Notes\n---\nFirst line\n";

describe("the wait before a page is written", () => {
  it("is 300 ms after the last key, and each key starts it again", async () => {
    vi.useFakeTimers();
    try {
      const vault = new MemoryVault({ "library/notes.md": PAGE });
      const events = { onState: vi.fn(), onNote: vi.fn(), onRenamed: vi.fn(), onConflict: vi.fn(), onMerged: vi.fn(), onError: vi.fn() } satisfies SessionEvents;
      const save = vi.spyOn(vault, "saveBody");
      // The default delay: the session is made as the page makes it.
      const session = new PageSession(vault, "library/notes.md", await vault.read("library/notes.md"), events);
      expect(SAVE_DELAY_MS).toBe(300);
      session.editBody("Typed once\n");
      await vi.advanceTimersByTimeAsync(SAVE_DELAY_MS - 1);
      expect(save).not.toHaveBeenCalled();
      session.editBody("Typed twice\n");
      await vi.advanceTimersByTimeAsync(SAVE_DELAY_MS - 1);
      expect(save).not.toHaveBeenCalled();
      await vi.advanceTimersByTimeAsync(1);
      expect(save).toHaveBeenCalledTimes(1);
      // What was written is what was typed last, byte for byte.
      // (The vault stamps `updated` on a write.)
      expect((await vault.read("library/notes.md")).text).toMatch(/^---\nid: 01K5Y2WE1C0MEPAGE000000001\ntitle: Notes\nupdated: [^\n]+\n---\nTyped twice\n$/);
    } finally {
      vi.useRealTimers();
    }
  });
});
