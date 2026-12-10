// A page whose file was moved or deleted outside the app keeps saving: its typing went to a
// recovered page, and the session goes on there, so what is typed next is written too and the
// footer never says "Saved" while nothing is written.

import { afterEach, describe, expect, it, vi } from "vitest";

import { MemoryVault } from "../preview/memory-vault";
import { PageSession, type SessionEvents } from "./page-session";

const PAGE = "---\nid: 01K5Y2WE1C0MEPAGE000000001\ntitle: Notes\n---\nFirst line\n";
const NOW = Date.UTC(2026, 8, 24, 8, 0, 0);

function setup() {
  const vault = new MemoryVault({ "library/notes.md": PAGE }, undefined, () => NOW);
  const events = { onState: vi.fn(), onNote: vi.fn(), onRenamed: vi.fn(), onConflict: vi.fn(), onMerged: vi.fn(), onError: vi.fn(), onRecovered: vi.fn(), onRecheck: vi.fn(), onUnsaved: vi.fn() } satisfies SessionEvents;
  return { vault, events, open: async () => new PageSession(vault, "library/notes.md", await vault.read("library/notes.md"), events, 10_000) };
}

const recoveredNotes = async (vault: MemoryVault) => (await vault.list()).filter((n) => n.title.startsWith("Notes (recovered)"));

afterEach(() => vi.useRealTimers());

describe("a page whose file went away while it was open", () => {
  it("writes what is typed after the recovery to the recovered page", async () => {
    vi.useFakeTimers();
    const { vault, events, open } = setup();
    const session = await open();
    await vault.trash("library/notes.md");
    session.editBody("Typed after it went\n");
    await session.flush();
    expect(events.onRecovered).toHaveBeenCalledTimes(1);
    const kept = (await recoveredNotes(vault))[0]!;
    expect(session.path).toBe(kept.path);

    session.editBody("Typed after it went\nand then more\n");
    await session.flush();

    expect((await vault.read(kept.path)).text).toContain("and then more\n");
    expect(events.onState).toHaveBeenLastCalledWith("saved");
    expect(session.busy).toBe(false);
    // One recovered page, however much is typed after.
    expect(await recoveredNotes(vault)).toHaveLength(1);
  });

  it("never says Saved while typing waits: typing done during the recovery is written next", async () => {
    vi.useFakeTimers();
    const { vault, events, open } = setup();
    const session = await open();
    await vault.trash("library/notes.md");
    const make = vault.create.bind(vault);
    vi.spyOn(vault, "create").mockImplementationOnce(async (...args) => {
      // Typed while the recovered page was being made.
      session.editBody("Typed after it went\nand during\n");
      return make(...args);
    });
    session.editBody("Typed after it went\n");
    await session.flush();
    expect(events.onState).toHaveBeenLastCalledWith("edited");
    expect(session.busy).toBe(true);
    await session.flush();
    const kept = (await recoveredNotes(vault))[0]!;
    expect((await vault.read(kept.path)).text).toContain("and during\n");
    expect(events.onState).toHaveBeenLastCalledWith("saved");
  });

  it("says a header change was not saved when there is no text to keep", async () => {
    vi.useFakeTimers();
    const { vault, events, open } = setup();
    const session = await open();
    await vault.trash("library/notes.md");
    session.editHeader("icon", "🚀");
    await session.flush();
    expect(events.onState).toHaveBeenLastCalledWith("failed");
    expect(events.onError).toHaveBeenCalledWith(expect.stringContaining("not saved"));
    expect(await recoveredNotes(vault)).toHaveLength(0);
  });

  it("keeps the typing and says it is not saved when no recovered page can be made", async () => {
    vi.useFakeTimers();
    const { vault, events, open } = setup();
    const session = await open();
    await vault.trash("library/notes.md");
    vi.spyOn(vault, "create").mockRejectedValue(new Error("The disk is full"));
    session.editBody("Typed after it went\n");
    await session.flush();
    expect(events.onState).toHaveBeenLastCalledWith("failed");
    expect(session.pendingBody).toBe("Typed after it went\n");
    expect(events.onUnsaved).toHaveBeenLastCalledWith("Typed after it went\n", expect.any(String));
  });
});
