// Looking at an earlier version leaves the page being written as it is: what
// was typed, the caret, how far it was scrolled and its undo are there again.

import { act, cleanup, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { openWithPanel } from "../panel/test-page";
import { MemoryVault } from "../workspace/preview/memory-vault";
import { flushPath, pageFor, pageHistory, pageView } from "../workspace/page/open-page";
import { usePrefs } from "../workspace/prefs";
import { useWorkspace } from "../workspace/store";
import { entriesOf } from "./entries";
import { lookAt, stopLooking, useLooking } from "./look-state";

const PATH = "library/notes.md";
let vault: MemoryVault;
let clock: number;

beforeEach(async () => {
  localStorage.clear();
  for (const place of Object.keys(useLooking.getState().at)) stopLooking(place);
  clock = new Date(2026, 8, 24, 8).getTime();
  vault = new MemoryVault({ [PATH]: "---\ntitle: Notes\nodd:   'kept'\n---\nStart\n" }, undefined, () => clock);
  for (const body of ["First draft\n\nShared line\n", "Second draft\n\nShared line\n"]) {
    clock += 20 * 60_000;
    await vault.saveBody(PATH, body, (await vault.read(PATH)).hash);
  }
});
afterEach(cleanup);

describe("the page behind an earlier version", () => {
  it.each([true, false])("is as it was left: typing, caret, scroll and undo (changes shown: %s)", async (historyChanges) => {
    usePrefs.getState().set({ historyChanges });
    const { editor } = await openWithPanel(vault, PATH, "history");
    const text = editor.querySelector<HTMLElement>(".ProseMirror")!;
    const main = editor.closest<HTMLElement>(".kasten-page-main")!;
    const session = pageFor(PATH)!;
    text.focus();
    const line = text.querySelector("p")!.firstChild as Text;
    await act(async () => {
      line.data = "Second draft, and more";
      await Promise.resolve();
      document.getSelection()!.collapse(text.querySelector("p")!.firstChild, 6);
      document.dispatchEvent(new Event("selectionchange"));
    });
    main.scrollTop = 120;
    const view = pageView(session);
    expect(view?.caret).toBe(7);
    const html = text.innerHTML;

    // Looked at at once: what was typed last may not even be saved yet.
    const entries = entriesOf(await vault.history(PATH));
    const oldest = entries.at(-1)!;
    const place = useWorkspace.getState().layout.focus;
    await act(async () => lookAt(place, { path: PATH, entry: oldest, entries }));
    const over = await screen.findByRole("region", { name: /^The page at / }, { timeout: 20_000 });
    await waitFor(() => expect(over.textContent).toContain("First draft"), { timeout: 20_000 });
    expect(main.inert).toBe(true);
    expect(text.isConnected).toBe(true);

    await act(async () => stopLooking(place));
    expect(main.inert).toBe(false);
    expect(editor.querySelector(".ProseMirror")).toBe(text);
    expect(text.innerHTML).toBe(html);
    expect(pageView(session)).toEqual(view);
    expect(main.scrollTop).toBe(120);
    expect(document.activeElement).toBe(text);
    // As every save does it: what was typed last is handed over first.
    await act(async () => flushPath(PATH));
    const saved = (await vault.read(PATH)).text;
    expect(saved).toMatch(/^---\ntitle: Notes\nodd: {3}'kept'\nupdated: .*\n---\n/);
    expect(saved.split("\n---\n")[1]).toBe("Second draft, and more\n\nShared line\n");
    act(() => void pageHistory(PATH)!.go("undo"));
    expect(text.querySelector("p")!.textContent).toBe("Second draft");
    act(() => void pageHistory(PATH)!.go("redo"));
    expect(text.querySelector("p")!.textContent).toBe("Second draft, and more");
  }, 40_000);
});
