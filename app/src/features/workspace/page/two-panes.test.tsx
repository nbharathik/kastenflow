// One page shown in two panes: each has an editor and saves of its own, on the
// same file.

import { act, cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, it } from "vitest";

import type { VaultClient } from "../../../lib/vault/types";
import { MemoryVault } from "../preview/memory-vault";
import { useWorkspace } from "../store";
import { NotePage } from "./NotePage";
import { filesChanged } from "./open-page";
import { unsavedFor } from "./unsaved";

/** As the desktop app's vault: typing that waits is kept on this computer. */
class DesktopVault extends MemoryVault {
  override readonly kind = "vault" as unknown as "preview";
}

const PATH = "library/plan.md";
const SEED = { [PATH]: "---\nid: 01K5Y2WE1C0ME000000000001\ntitle: Plan\n---\nFirst line\n\nSecond line\n\nThird line\n" };

let vault: DesktopVault;
let client: VaultClient;

/** Shows the page in a pane, once its editor is there. */
async function show(pane: string): Promise<void> {
  render(
    <section aria-label={pane}>
      <NotePage client={client} path={PATH} />
    </section>,
  );
  await expect.poll(() => words(pane), { timeout: 20_000 }).toContain("line");
}

const editor = (pane: string) => within(screen.getByRole("region", { name: pane })).queryByTestId("page-editor");
const words = (pane: string) => editor(pane)?.textContent ?? "";

/** Types in the pane's paragraph that says `was`, as keys do: the editor has it, nothing else yet. */
async function type(pane: string, was: string, now: string): Promise<void> {
  const line = [...editor(pane)!.querySelectorAll(".ProseMirror p")].find((p) => p.textContent === was)!.firstChild as Text;
  await act(async () => {
    line.data = now;
    await Promise.resolve();
  });
}

const file = async () => (await vault.read(PATH)).text;
const toasts = () => useWorkspace.getState().toasts.map((t) => t.text);
const paths = async () => (await vault.list()).map((n) => n.path);
/** What the watcher says once files were written, whoever wrote them. */
const settle = () =>
  act(async () => {
    await new Promise((done) => setTimeout(done, 700));
    filesChanged([PATH]);
    await new Promise((done) => setTimeout(done, 300));
  });

beforeEach(async () => {
  localStorage.clear();
  vault = new DesktopVault(SEED);
  useWorkspace.setState({ toasts: [] });
  await useWorkspace.getState().connect({ client: vault });
  client = useWorkspace.getState().client!;
});
afterEach(cleanup);

it("a page opened beside itself straight after typing gets the words, and is not told that they were lost", async () => {
  await show("left");
  await type("left", "First line", "First line, typed on the left");
  await expect.poll(() => unsavedFor(PATH)?.body).toContain("typed on the left");
  await show("right");
  await settle();
  expect(words("right")).toContain("typed on the left");
  expect(await file()).toContain("First line, typed on the left");
  expect(toasts()).toEqual([]);
});

it("what one pane saves shows in the other, which goes on from it", async () => {
  await show("left");
  await show("right");
  await type("left", "First line", "First line, typed on the left");
  await settle();
  expect(words("right")).toContain("typed on the left");
  expect(toasts()).toEqual([]);

  await type("right", "Third line", "Third line, typed on the right");
  await settle();
  expect(words("left")).toContain("typed on the right");
  expect(await file()).toContain("First line, typed on the left\n\nSecond line\n\nThird line, typed on the right");
  expect(await paths()).toEqual([PATH]);
  expect(toasts()).toEqual([]);
});

it("typing in both before either is saved is all in the file", async () => {
  await show("left");
  await show("right");
  await type("left", "First line", "First line, typed on the left");
  await type("right", "Third line", "Third line, typed on the right");
  await settle();
  await settle();
  expect(await file()).toContain("First line, typed on the left\n\nSecond line\n\nThird line, typed on the right");
  expect(await paths()).toEqual([PATH]);
  for (const pane of ["left", "right"]) {
    expect(words(pane)).toContain("typed on the left");
    expect(words(pane)).toContain("typed on the right");
  }
  // Both were typed here: nothing came from outside the app.
  expect(toasts()).toEqual([]);
});

it("a page renamed from the sidebar shows its new name in every pane, also with Undo, and goes on being written in", async () => {
  await show("left");
  await show("right");
  const title = (pane: string) => within(screen.getByRole("region", { name: pane })).getByRole<HTMLTextAreaElement>("textbox", { name: "Page title" }).value;
  await act(() => useWorkspace.getState().rename(PATH, "Better plan"));
  await expect.poll(() => [title("left"), title("right")]).toEqual(["Better plan", "Better plan"]);
  await act(async () => useWorkspace.getState().toasts.at(-1)!.action!.run());
  await expect.poll(() => [title("left"), title("right")]).toEqual(["Plan", "Plan"]);
  await type("left", "First line", "First line, after the names");
  await expect.poll(file, { timeout: 5_000 }).toContain("First line, after the names");
  expect(await file()).toContain("title: Plan");
  expect(await paths()).toEqual([PATH]);
});
