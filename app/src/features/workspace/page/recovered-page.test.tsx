// A page whose file is moved or deleted outside the app: the open page becomes the recovered
// page, so typing after the notice is saved there and nothing is kept under the old path.

import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { MemoryVault } from "../preview/memory-vault";
import { useWorkspace } from "../store";
import { unsavedFor, writeUnsavedNow } from "./unsaved";
import { useNoteSession } from "./use-note-session";

const ALPHA = "library/alpha.md";
const SEED = { [ALPHA]: "---\nid: 01K5Y2WE1C0MEALPHA00000001\ntitle: Alpha\n---\nFirst line\n" };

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
});

describe("typing after a page was moved or deleted outside", () => {
  it("is saved to the recovered page, which is now the open page", async () => {
    const vault = new DesktopVault(SEED);
    const { result } = renderHook(() => useNoteSession(vault, ALPHA));
    await waitFor(() => expect(result.current.loaded?.body).toBe("First line\n"));
    const session = result.current.session.current!;
    await vault.trash(ALPHA);
    session.editBody("Typed after it went\n");
    await act(() => session.flush());
    const kept = (await vault.list()).find((n) => n.title === "Alpha (recovered)")!;
    expect(session.path).toBe(kept.path);
    expect(useWorkspace.getState().toasts.some((t) => t.text.includes("Alpha (recovered)"))).toBe(true);
    writeUnsavedNow();
    expect(unsavedFor(ALPHA)).toBeNull();

    session.editBody("Typed after it went\nand more\n");
    await act(() => session.flush());

    expect((await vault.read(kept.path)).text).toContain("and more\n");
    expect(result.current.session.current).toBe(session);
    writeUnsavedNow();
    expect(unsavedFor(kept.path)).toBeNull();
  });
});
