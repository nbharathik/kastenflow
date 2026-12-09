// A page opened after a crash puts back the typing that wasn't written yet,
// and its save keeps whatever changed in the note meanwhile.

import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { MemoryVault } from "../preview/memory-vault";
import { useNoteSession } from "./use-note-session";
import { writeUnsavedNow } from "./unsaved";

const PAGE = "---\nid: 01K5Y2WE1C0MEPAGE000000001\ntitle: Notes\n---\nFirst line\n";
const KEY = "kasten.unsaved:\u0000library/notes.md";

/** The preview vault, standing in for the desktop app's, which keeps typing. */
class DesktopVault extends MemoryVault {
  override readonly kind = "vault" as unknown as "preview";
}

const keep = (body: string, base: string, id: string | null) =>
  localStorage.setItem(KEY, JSON.stringify({ body, base, id, at: Date.now() }));

beforeEach(() => localStorage.clear());
afterEach(() => {
  cleanup();
  writeUnsavedNow();
});

describe("typing kept through a crash", () => {
  it("goes back into its page, is written, and is then forgotten", async () => {
    const vault = new DesktopVault({ "library/notes.md": PAGE });
    const note = await vault.read("library/notes.md");
    keep("Typed before the crash\n", note.hash, note.meta.id);

    const { result } = renderHook(() => useNoteSession(vault, "library/notes.md"));
    await waitFor(() => expect(result.current.loaded?.body).toBe("Typed before the crash\n"));
    await act(() => result.current.session.current!.flush());
    expect((await vault.read("library/notes.md")).text).toContain("Typed before the crash\n");
    writeUnsavedNow();
    expect(localStorage.getItem(KEY)).toBeNull();
  });

  it("keeps both versions when the note changed since", async () => {
    const vault = new DesktopVault({ "library/notes.md": PAGE });
    const note = await vault.read("library/notes.md");
    keep("Typed before the crash\n", note.hash, note.meta.id);
    await vault.saveBody("library/notes.md", "Changed on the laptop\n", note.hash);

    const { result } = renderHook(() => useNoteSession(vault, "library/notes.md"));
    await waitFor(() => expect(result.current.loaded?.body).toBe("Typed before the crash\n"));
    await act(() => result.current.session.current!.flush());
    const texts = await Promise.all((await vault.list()).map(async (n) => (await vault.read(n.path)).text));
    expect(texts.some((t) => t.includes("Typed before the crash"))).toBe(true);
    expect(texts.some((t) => t.includes("Changed on the laptop"))).toBe(true);
  });

  it("stays out of a note it wasn't typed in", async () => {
    const vault = new DesktopVault({ "library/notes.md": PAGE.replace("PAGE000000001", "OTHER00000001") });
    keep("Another vault's typing\n", "an-old-hash", "01K5Y2WE1C0MEPAGE000000001");
    const { result } = renderHook(() => useNoteSession(vault, "library/notes.md"));
    await waitFor(() => expect(result.current.loaded?.body).toBe("First line\n"));
    expect(localStorage.getItem(KEY)).toContain("Another vault's typing");
  });

  it("offers typing kept before 1.2.5 (under the path alone) once, to the note whose id it carries", async () => {
    const vault = new DesktopVault({ "library/notes.md": PAGE });
    const note = await vault.read("library/notes.md");
    const LEGACY = "kasten.unsaved:library/notes.md";
    localStorage.setItem(LEGACY, JSON.stringify({ body: "Typed before 1.2.5\n", base: note.hash, id: note.meta.id, at: Date.now() }));

    const { result } = renderHook(() => useNoteSession(vault, "library/notes.md"));
    await waitFor(() => expect(result.current.loaded?.body).toBe("Typed before 1.2.5\n"));
    // Taken in under the vault's key first, and offered no more.
    expect(JSON.parse(localStorage.getItem(KEY)!).body).toBe("Typed before 1.2.5\n");
    expect(localStorage.getItem(LEGACY)).toBeNull();
    await act(() => result.current.session.current!.flush());
    expect((await vault.read("library/notes.md")).text).toContain("Typed before 1.2.5\n");
  });

  it("leaves typing kept before 1.2.5 alone when its id is not the note's, or says what the note says", async () => {
    const vault = new DesktopVault({ "library/notes.md": PAGE });
    const LEGACY = "kasten.unsaved:library/notes.md";
    localStorage.setItem(LEGACY, JSON.stringify({ body: "Another note's typing\n", base: "an-old-hash", id: "01K5OTHERNOTE0000000000000", at: Date.now() }));
    const first = renderHook(() => useNoteSession(vault, "library/notes.md"));
    await waitFor(() => expect(first.result.current.loaded?.body).toBe("First line\n"));
    expect(localStorage.getItem(LEGACY)).toContain("Another note's typing");
    first.unmount();

    const note = await vault.read("library/notes.md");
    localStorage.setItem(LEGACY, JSON.stringify({ body: "First line\n", base: "an-old-hash", id: note.meta.id, at: Date.now() }));
    const second = renderHook(() => useNoteSession(vault, "library/notes.md"));
    await waitFor(() => expect(second.result.current.loaded?.body).toBe("First line\n"));
    expect(localStorage.getItem(LEGACY)).toBeNull();
  });

  it("keeps typing that waits for a rename's save under the note's new path, with the note's own id", async () => {
    class FailingBody extends DesktopVault {
      override async saveBody(): Promise<never> {
        throw new Error("disk is busy");
      }
    }
    const vault = new FailingBody({ "library/notes.md": PAGE });
    const { result } = renderHook(() => useNoteSession(vault, "library/notes.md"));
    await waitFor(() => expect(result.current.loaded?.body).toBe("First line\n"));
    const session = result.current.session.current!;
    session.editBody("Typed while it was renamed\n");
    session.rename("Renamed notes");
    await act(() => session.flush());
    writeUnsavedNow();
    expect(session.path).not.toBe("library/notes.md");
    expect(localStorage.getItem(KEY)).toBeNull();
    const kept = JSON.parse(localStorage.getItem(`kasten.unsaved:\u0000${session.path}`)!);
    expect(kept.body).toBe("Typed while it was renamed\n");
    expect(kept.id).toBe(session.id);
    expect(session.id).not.toBeNull();
  });

  it("isn't kept at all in the browser preview", async () => {
    const vault = new MemoryVault({ "library/notes.md": PAGE });
    const note = await vault.read("library/notes.md");
    keep("Typed in the preview\n", note.hash, note.meta.id);
    const { result } = renderHook(() => useNoteSession(vault, "library/notes.md"));
    await waitFor(() => expect(result.current.loaded?.body).toBe("First line\n"));
  });
});
