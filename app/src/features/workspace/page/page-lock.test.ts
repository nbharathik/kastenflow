// Locking a page says "Locked" only when the lock reached the file: a save that failed has its own words, and no false success.

import { afterEach, describe, expect, it, vi } from "vitest";

import { MemoryVault } from "../preview/memory-vault";
import { useWorkspace } from "../store";
import { registerPage } from "./open-page";
import { setLocked } from "./page-lock";
import { PageSession, type SessionEvents } from "./page-session";

const PAGE = "---\nid: 01K5Y2WE1C0MEPAGE000000001\ntitle: Notes\nupdated: 2026-09-23T08:00:00Z\n---\nFirst line\n";
const NOW = Date.UTC(2026, 8, 24, 8, 0, 0);

let forget: (() => void) | null = null;
afterEach(() => {
  forget?.();
  vi.useRealTimers();
});

async function open() {
  const vault = new MemoryVault({ "library/notes.md": PAGE }, undefined, () => NOW);
  const events = { onState: vi.fn(), onNote: vi.fn(), onRenamed: vi.fn(), onConflict: vi.fn(), onMerged: vi.fn(), onError: vi.fn() } satisfies SessionEvents;
  const note = await vault.read("library/notes.md");
  const session = new PageSession(vault, "library/notes.md", note, events, 10_000);
  forget = registerPage(session, () => {}, () => {});
  const toast = vi.fn();
  useWorkspace.setState({ toast } as never);
  return { vault, events, session, note, toast };
}

describe("locking the open page", () => {
  it("says it is locked when the lock was written", async () => {
    const { note, toast } = await open();
    await setLocked(note.meta, true);
    expect(toast).toHaveBeenCalledWith(expect.stringContaining("Locked"), expect.anything());
  });

  it("does not say it is locked when the save failed", async () => {
    vi.useFakeTimers();
    const { vault, session, note, toast, events } = await open();
    vi.spyOn(vault, "setMeta").mockRejectedValue(new Error("The file is locked by another program"));
    await setLocked(note.meta, true);
    expect(events.onError).toHaveBeenCalledWith("The file is locked by another program");
    expect(toast).not.toHaveBeenCalled();
    expect(session.holds("locked")).toBe(true);
    vi.clearAllTimers();
  });
});
