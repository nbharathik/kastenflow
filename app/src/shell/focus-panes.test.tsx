// Focus mode leaves one pane in sight. The others are hidden, not closed:
// what stood in them is there again, the same elements in the same places,
// and the layout that is saved has them all the while.

import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it } from "vitest";

import { MemoryVault } from "../features/workspace/preview/memory-vault";
import { useWorkspace } from "../features/workspace/store";
import { derive } from "../features/workspace/store-layout";
import { initialLayout } from "../features/workspace/tabs";
import { openVaultWindow } from "../features/workspace/vault-window";
import { useShell } from "../lib/store";
import { AppShell } from "./AppShell";

const SEED = {
  "library/one.md": "---\ntitle: One\n---\nFirst.\n",
  "library/two.md": "---\ntitle: Two\n---\nSecond.\n",
};

beforeEach(() => {
  localStorage.clear();
  useWorkspace.setState({ client: null, ready: false, navigated: false, notes: [], ...derive(initialLayout()), stack: [], stackOpen: false, recent: [], toasts: [] });
  useShell.setState({ sidebarOpen: true, focusMode: false, paletteOpen: false, panels: [] });
});
afterEach(cleanup);

const panes = () => [...document.querySelectorAll<HTMLElement>("[data-pane-id]")];
const inSight = () => panes().filter((pane) => pane.style.display !== "none");
const focusMode = () => act(async () => useShell.getState().toggleFocus());

async function two() {
  const view = render(<AppShell connect={async () => ({ client: new MemoryVault(SEED) })} />);
  await screen.findByRole("navigation", { name: "Sidebar" });
  await act(async () => useWorkspace.getState().openPath("library/one.md"));
  await act(async () => useWorkspace.getState().splitRight({ view: "page", path: "library/two.md" }));
  await expect.poll(() => document.querySelectorAll(".ProseMirror").length, { timeout: 20_000 }).toBe(2);
  return view;
}

it("brings every pane back as it was", async () => {
  await two();
  const before = panes();
  const editors = [...document.querySelectorAll(".ProseMirror")];
  const layout = useWorkspace.getState().layout;
  await focusMode();
  expect(inSight()).toEqual([before[1]]);
  expect(useWorkspace.getState().layout).toBe(layout);
  await focusMode();
  expect(inSight()).toEqual(before);
  expect([...document.querySelectorAll(".ProseMirror")]).toEqual(editors);
}, 60_000);

it("has every pane after a restart in focus mode", async () => {
  const view = await two();
  const ids = panes().map((pane) => pane.dataset.paneId);
  await focusMode();
  view.unmount();
  // A new start: the window has no vault open, and knows only what was saved.
  openVaultWindow("/another");
  useShell.setState({ focusMode: false });
  useWorkspace.setState({ client: null, ready: false, navigated: false, notes: [], ...derive(initialLayout()) });
  render(<AppShell connect={async () => ({ client: new MemoryVault(SEED) })} />);
  await expect.poll(() => inSight().length, { timeout: 20_000 }).toBe(2);
  expect(inSight().map((pane) => pane.dataset.paneId)).toEqual(ids);
  expect(useWorkspace.getState().layout.panes.map((pane) => pane.tabs.at(-1)!.place.path)).toEqual(["library/one.md", "library/two.md"]);
}, 60_000);
