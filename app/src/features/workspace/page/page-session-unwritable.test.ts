// When the editor cannot turn the page into Markdown, nothing is written, and the page says so: the
// footer shows "Not saved", the typed words are kept on this computer, and a later good change that
// is written does not turn it back to "Saved" while the lost words are still not in the file.

import { afterEach, describe, expect, it, vi } from "vitest";

import { MemoryVault } from "../preview/memory-vault";
import { PageSession, type SessionEvents } from "./page-session";

const PAGE = "---\nid: 01K5Y2WE1C0MEPAGE000000001\ntitle: Notes\n---\nFirst line\n";

function setup() {
  const vault = new MemoryVault({ "library/notes.md": PAGE });
  const events = { onState: vi.fn(), onNote: vi.fn(), onRenamed: vi.fn(), onConflict: vi.fn(), onMerged: vi.fn(), onError: vi.fn(), onUnsaved: vi.fn() } satisfies SessionEvents;
  return { vault, events, open: async () => new PageSession(vault, "library/notes.md", await vault.read("library/notes.md"), events, 10_000) };
}

afterEach(() => vi.useRealTimers());

describe("typing the editor could not turn into Markdown", () => {
  it("shows Not saved, tells why, and keeps the words as a crash copy", async () => {
    const { vault, events, open } = setup();
    const session = await open();
    const base = session.currentHash;

    session.failEdit("Words typed\n", "This page could not be written");

    expect(events.onState).toHaveBeenLastCalledWith("failed");
    expect(events.onError).toHaveBeenCalledWith("This page could not be written");
    expect(events.onUnsaved).toHaveBeenLastCalledWith("Words typed\n", base);
    expect((await vault.read("library/notes.md")).text).toBe(PAGE);
  });

  it("is not turned to Saved by a header write while the words are still lost", async () => {
    const { events, open } = setup();
    const session = await open();
    session.failEdit("Words typed\n", "This page could not be written");

    session.editHeader("icon", "🚀");
    await session.flush();

    expect(events.onState).toHaveBeenLastCalledWith("failed");
    expect(events.onUnsaved).not.toHaveBeenLastCalledWith(null, expect.anything());
  });

  it("is Saved again once a good change is written", async () => {
    const { vault, events, open } = setup();
    const session = await open();
    session.failEdit("Words typed\n", "This page could not be written");

    session.editBody("First line\nBack to something that saves\n");
    await session.flush();

    expect(events.onState).toHaveBeenLastCalledWith("saved");
    expect(events.onUnsaved).toHaveBeenLastCalledWith(null, expect.any(String));
    expect((await vault.read("library/notes.md")).text).toContain("Back to something that saves");
  });
});
