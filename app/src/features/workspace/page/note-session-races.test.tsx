// A page's last writes land after the reader has moved on, or while they keep typing:
// a save that ends in a conflict or a merge for a page that is no longer open must not
// put that page in place of the one that is, typing done during a conflicting save is
// kept in the one copy without a "typing put back" scare, and leaving for another
// window that is still visible writes what is waiting.

import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { MemoryVault } from "../preview/memory-vault";
import { useWorkspace } from "../store";
import { unsavedFor, writeUnsavedNow } from "./unsaved";
import { useNoteSession } from "./use-note-session";

const ALPHA = "library/alpha.md";
const BETA = "library/beta.md";
const SEED = {
  [ALPHA]: "---\nid: 01K5Y2WE1C0MEALPHA00000001\ntitle: Alpha\n---\nFirst line\n",
  [BETA]: "---\nid: 01K5Y2WE1C0MEBETA000000001\ntitle: Beta\n---\nBeta text\n",
};

/** The preview vault, standing in for the desktop app's, which keeps typing. */
class DesktopVault extends MemoryVault {
  override readonly kind = "vault" as unknown as "preview";
}

beforeEach(() => {
  localStorage.clear();
  useWorkspace.setState({ toasts: [] });
});
afterEach(() => {
  cleanup();
  writeUnsavedNow();
  vi.restoreAllMocks();
});

/** Holds the next body save back until the returned function is called. */
function holdNextSave(vault: MemoryVault): () => void {
  let release!: () => void;
  const gate = new Promise<void>((resolve) => (release = resolve));
  const save = vault.saveBody.bind(vault);
  vi.spyOn(vault, "saveBody").mockImplementationOnce(async (...args) => {
    await gate;
    return save(...args);
  });
  return release;
}

/** The file changes outside the app, on the line the page's typing also changes. */
async function changeOutside(vault: MemoryVault, path: string, body: string): Promise<void> {
  await vault.saveBody(path, body, (await vault.read(path)).hash);
}

const settle = () => act(async () => void (await new Promise((resolve) => setTimeout(resolve, 40))));
const toasts = () => useWorkspace.getState().toasts.map((t) => t.text);
const copies = async (vault: MemoryVault) => {
  const found = (await vault.list()).filter((n) => n.path.includes("(conflict"));
  return Promise.all(found.map(async (n) => (await vault.read(n.path)).text));
};

describe("a save that ends after the reader moved to another page", () => {
  it("leaves the open page alone when it ends in a conflict, and says where the copy is", async () => {
    const vault = new DesktopVault(SEED);
    const { result, rerender } = renderHook(({ path }) => useNoteSession(vault, path), { initialProps: { path: ALPHA } });
    await waitFor(() => expect(result.current.loaded?.body).toBe("First line\n"));
    await changeOutside(vault, ALPHA, "Changed elsewhere\n");
    const release = holdNextSave(vault);
    result.current.session.current!.editBody("Mine\n");

    // Leaving writes the typing, which is held back while the next page opens.
    rerender({ path: BETA });
    await waitFor(() => expect(result.current.loaded?.note.meta.path).toBe(BETA));
    release();
    await settle();

    expect(result.current.loaded?.note.meta.path).toBe(BETA);
    expect(result.current.session.current?.path).toBe(BETA);
    expect(result.current.conflict).toBeNull();
    expect((await copies(vault)).some((t) => t.includes("Mine\n"))).toBe(true);
    expect(toasts().some((t) => t.includes("Alpha") && t.includes("copy"))).toBe(true);
  });

  it("leaves the open page alone when it ends in a merge, and says both edits were kept", async () => {
    const vault = new DesktopVault({ ...SEED, [ALPHA]: SEED[ALPHA] + "Second\n\nThird\n\nFourth\n" });
    const { result, rerender } = renderHook(({ path }) => useNoteSession(vault, path), { initialProps: { path: ALPHA } });
    await waitFor(() => expect(result.current.loaded?.body).toBe("First line\nSecond\n\nThird\n\nFourth\n"));
    // A line far from the typing changes outside, so the two edits merge.
    await changeOutside(vault, ALPHA, "First line\nSecond\n\nThird\n\nFourth, changed elsewhere\n");
    const release = holdNextSave(vault);
    result.current.session.current!.editBody("First line, mine\nSecond\n\nThird\n\nFourth\n");

    rerender({ path: BETA });
    await waitFor(() => expect(result.current.loaded?.note.meta.path).toBe(BETA));
    release();
    await settle();

    expect(result.current.loaded?.note.meta.path).toBe(BETA);
    expect(result.current.session.current?.path).toBe(BETA);
    const text = (await vault.read(ALPHA)).text;
    expect(text).toContain("First line, mine");
    expect(text).toContain("changed elsewhere");
    expect(toasts().some((t) => t.includes("Alpha") && t.includes("both edits"))).toBe(true);
  });
});

describe("typing during a save that ends in a conflict", () => {
  it("goes into the one copy, with no second copy and no typing put back later", async () => {
    const vault = new DesktopVault(SEED);
    const { result } = renderHook(() => useNoteSession(vault, ALPHA));
    await waitFor(() => expect(result.current.loaded?.body).toBe("First line\n"));
    await changeOutside(vault, ALPHA, "Changed elsewhere\n");
    const release = holdNextSave(vault);
    const session = result.current.session.current!;
    session.editBody("Mine\n");
    const writing = session.flush();
    await settle();
    // Typed while the save was on its way.
    session.editBody("Mine, and more\n");
    release();
    await act(() => writing);
    await waitFor(() => expect(result.current.conflict).not.toBeNull());
    await settle();

    const found = await copies(vault);
    expect(found).toHaveLength(1);
    expect(found[0]).toContain("Mine, and more\n");
    expect((await vault.read(ALPHA)).text).toContain("Changed elsewhere\n");
    expect(result.current.loaded?.body).toBe("Changed elsewhere\n");
    expect(toasts().some((t) => t.includes("put back"))).toBe(false);
    writeUnsavedNow();
    expect(unsavedFor(ALPHA)).toBeNull();
  });
});

describe("leaving the window", () => {
  it("writes what is waiting when another window that is still visible takes the focus", async () => {
    const vault = new DesktopVault(SEED);
    vi.spyOn(document, "visibilityState", "get").mockReturnValue("visible");
    const { result } = renderHook(() => useNoteSession(vault, ALPHA));
    await waitFor(() => expect(result.current.loaded?.body).toBe("First line\n"));
    result.current.session.current!.editBody("Typed before the switch\n");
    window.dispatchEvent(new Event("blur"));
    // Well before the pause that writes it anyway.
    await waitFor(async () => expect((await vault.read(ALPHA)).text).toContain("Typed before the switch"), { timeout: 300 });
  });
});

describe("a page that cannot be opened", () => {
  it("gives way to the page that was open before it, with what was typed there", async () => {
    const vault = new DesktopVault(SEED);
    const { result, rerender } = renderHook(({ path }) => useNoteSession(vault, path), { initialProps: { path: ALPHA } });
    await waitFor(() => expect(result.current.loaded?.body).toBe("First line\n"));
    act(() => result.current.session.current!.editBody("First line, typed on\n"));
    rerender({ path: "library/none.md" });
    await waitFor(() => expect(result.current.error).toContain("none.md"));
    rerender({ path: ALPHA });
    await waitFor(() => expect(result.current.error).toBeNull());
    expect(result.current.loaded?.body).toBe("First line, typed on\n");
    await waitFor(async () => expect((await vault.read(ALPHA)).text).toContain("First line, typed on"));
    expect(await copies(vault)).toEqual([]);
  });
});
