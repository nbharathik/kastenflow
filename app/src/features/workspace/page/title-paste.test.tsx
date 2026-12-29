// A text pasted into the title of a page just made: its first line is the
// title and the rest is in the page, with its paragraphs.

import { act, cleanup, createEvent, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it } from "vitest";

import { useShell } from "../../../lib/store";
import { MemoryVault } from "../preview/memory-vault";
import { useWorkspace } from "../store";
import { NotePage } from "./NotePage";

const PATH = "library/new.md";
let vault: MemoryVault;

beforeEach(async () => {
  localStorage.clear();
  vault = new MemoryVault({ [PATH]: "---\ntitle: ''\n---\n" });
  useWorkspace.setState({ place: { view: "home" }, back: [], forward: [], toasts: [] });
  await useWorkspace.getState().connect({ client: vault });
  useWorkspace.getState().openPath(PATH);
  useShell.setState({ panels: [] });
});
afterEach(cleanup);

it("puts the first line in the title and the rest in the page", async () => {
  render(<NotePage client={vault} path={PATH} />);
  const title = (await screen.findByRole("textbox", { name: "Page title" }, { timeout: 20_000 })) as HTMLTextAreaElement;
  await waitFor(() => expect(document.querySelector(".ProseMirror")).toBeTruthy(), { timeout: 20_000 });
  act(() => title.focus());
  const text = "My talk\n\nThe first paragraph.\n\n- a\n- b\n";
  // Once the editor is ready the paste is taken; before that it is a title like any other.
  let taken = false;
  await waitFor(
    () => {
      const paste = createEvent.paste(title, { clipboardData: { files: [], getData: (type: string) => (type === "text/plain" ? text : "") } });
      act(() => void fireEvent(title, paste));
      taken = paste.defaultPrevented;
      expect(taken).toBe(true);
    },
    { timeout: 20_000 },
  );
  expect(title.value).toBe("My talk");
  expect(document.activeElement).toBe(document.querySelector(".ProseMirror"));
  await waitFor(
    async () => {
      const note = (await vault.list())[0]!;
      expect(note.title).toBe("My talk");
      expect((await vault.read(note.path)).text).toMatch(/\n---\nThe first paragraph\.\n\n- a\n- b\n$/);
    },
    { timeout: 10_000 },
  );
});
