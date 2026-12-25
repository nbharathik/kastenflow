// Where the cursor is as a page opens: in the title of a new page, in the text
// of an empty page or journal day, and never taken from a field the person went on to.

import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it } from "vitest";

import { MemoryVault } from "../preview/memory-vault";
import { useWorkspace } from "../store";
import { derive } from "../store-layout";
import { initialLayout } from "../tabs";
import { NotePage } from "./NotePage";

const DAY = "journal/2026-03-04.md";
const EMPTY = "pages/Empty.md";
let vault: MemoryVault;
let late: () => void;

beforeEach(async () => {
  localStorage.clear();
  vault = new MemoryVault({ [DAY]: "---\ntitle: 2026-03-04\n---\n", [EMPTY]: "---\ntitle: Empty\n---\n" });
  useWorkspace.setState({ ...derive(initialLayout()), notes: [], recent: [], toasts: [] });
  await useWorkspace.getState().connect({ client: vault });
  // Reads wait until they are let go: what the person does meanwhile comes first.
  const client = useWorkspace.getState().client!;
  const gate = new Promise<void>((go) => (late = go));
  const read = client.read.bind(client);
  client.read = (path) => gate.then(() => read(path));
});
afterEach(cleanup);

function show(path: string, peek = false) {
  render(
    <>
      <input aria-label="Elsewhere" />
      <NotePage client={useWorkspace.getState().client!} path={path} peek={peek} />
    </>,
  );
}
const newDraftPath = () => {
  act(() => useWorkspace.getState().newPage());
  return useWorkspace.getState().place.path!;
};
const title = () => screen.findByRole("textbox", { name: "Page title" }, { timeout: 20_000 });
const elsewhere = () => screen.getByRole("textbox", { name: "Elsewhere" });
const editorReady = () => expect.poll(() => document.querySelector(".kasten-page-body .ProseMirror") !== null, { timeout: 20_000 }).toBe(true);
const inText = () => document.activeElement?.closest(".ProseMirror") !== null && document.activeElement !== document.body;

it.each([false, true])("a new page starts in its title (in a peek: %s), and Enter goes to the text", async (peek) => {
  show(newDraftPath(), peek);
  // The field that had the focus as the page was asked for does not keep it.
  elsewhere().focus();
  await act(async () => late());
  const field = await title();
  expect(document.activeElement).toBe(field);
  // Enter pressed before the editor is there is not lost.
  fireEvent.keyDown(field, { key: "Enter" });
  await editorReady();
  await expect.poll(inText, { timeout: 5000 }).toBe(true);
});

it("a new page leaves the focus in a field the person went on to while it loaded", async () => {
  show(newDraftPath());
  fireEvent.pointerDown(elsewhere());
  elsewhere().focus();
  await act(async () => late());
  await title();
  expect(document.activeElement).toBe(elsewhere());
});

it("an empty journal day starts in its text", async () => {
  show(DAY);
  await act(async () => late());
  await editorReady();
  await expect.poll(inText, { timeout: 5000 }).toBe(true);
});

it("an empty journal day leaves the focus to whoever went on elsewhere", async () => {
  show(DAY);
  elsewhere().focus();
  await act(async () => late());
  await editorReady();
  await act(async () => void (await new Promise((r) => setTimeout(r, 100))));
  expect(document.activeElement).toBe(elsewhere());
});

it("an empty journal day in a pane that is not in use takes no focus", async () => {
  const { PaneContext } = await import("../pane-context");
  render(
    <PaneContext.Provider value="another-pane">
      <NotePage client={useWorkspace.getState().client!} path={DAY} />
    </PaneContext.Provider>,
  );
  await act(async () => late());
  await editorReady();
  await act(async () => void (await new Promise((r) => setTimeout(r, 100))));
  expect(inText()).toBe(false);
});

it.each([false, true])("an empty page in a tab starts in its text, unless the person is elsewhere (%s)", async (busy) => {
  const { TabContext } = await import("../pane-context");
  render(
    <TabContext.Provider value="a-tab">
      <input aria-label="Elsewhere" />
      <NotePage client={useWorkspace.getState().client!} path={EMPTY} />
    </TabContext.Provider>,
  );
  if (busy) elsewhere().focus();
  await act(async () => late());
  await editorReady();
  if (!busy) return expect.poll(inText, { timeout: 5000 }).toBe(true);
  await act(async () => void (await new Promise((r) => setTimeout(r, 100))));
  expect(document.activeElement).toBe(elsewhere());
});
