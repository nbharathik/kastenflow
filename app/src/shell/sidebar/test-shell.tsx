// Shared by the tests of pages and projects in the tree: a small vault of
// three projects, the shell drawn against the browser preview's MemoryVault, and
// drags as jsdom can do them.

import { createEvent, fireEvent, render, screen } from "@testing-library/react";

import { useBoards } from "../../features/boards/store";
import { usePrefs } from "../../features/workspace/prefs";
import { MemoryVault } from "../../features/workspace/preview/memory-vault";
import { keyOfPath } from "../../features/workspace/project-order";
import { derive } from "../../features/workspace/store-layout";
import { useWorkspace } from "../../features/workspace/store";
import { initialLayout } from "../../features/workspace/tabs";
import { useShell } from "../../lib/store";
import { AppShell } from "../AppShell";
import { section, tree } from "./test-tree";
import { forgetTree } from "./tree-state";

export const BETA = "---\ntitle: Beta\ntype: project\n---\nSecond.\n";
export const GAMMA = "projects/gamma/_project.md";
export const SEED: Record<string, string> = {
  "projects/alpha/_project.md": "---\ntitle: Alpha\ntype: project\n---\nFirst.\n",
  "projects/beta/_project.md": BETA,
  "projects/beta/pages/plan.md": "---\ntitle: Plan\n---\nSoon.\n",
  [GAMMA]: "---\ntitle: Gamma\ntype: project\n---\nThird.\n",
};
/** The same vault with Gamma archived. */
export const ARCHIVED = { ...SEED, [GAMMA]: "---\ntitle: Gamma\ntype: project\nprops:\n  archived: true\n---\nThird.\n" };

/** A fresh window: no preferences, nothing open. */
export function freshWindow(): void {
  localStorage.clear();
  forgetTree();
  usePrefs.setState({ favourites: [], projectOrder: [], pinnedProjects: [], pinnedPages: [], foldedSections: [], sidebarShowCards: false, navPinned: null });
  useBoards.setState({ list: [], loaded: false });
  useWorkspace.setState({ client: null, ready: false, notes: [], ...derive(initialLayout()), stack: [], stackOpen: false, recent: [], toasts: [] });
  useShell.setState({ sidebarOpen: true, focusMode: false, paletteOpen: false, panels: [] });
}

/** Draws the shell on `vault`, and waits for its projects. */
export async function renderShell(vault: MemoryVault): Promise<void> {
  render(<AppShell connect={async () => ({ client: vault })} />);
  await screen.findByRole("treeitem", { name: "Alpha" });
}

/** The pages and projects at the top (not the archived ones), top to bottom: a project by its folder, a page by its path. */
export const order = () => [...section("Pages").querySelectorAll<HTMLElement>('[aria-level="2"][data-row-path]')].map((el) => keyOfPath(el.dataset.rowPath!));

/** The insertion line, on show or not. */
export const line = () => tree().parentElement!.querySelector<HTMLElement>(".side-line")!;

/** Puts a row on screen, 28 px tall from `top`. */
export function place(row: HTMLElement, top = 0): void {
  row.getBoundingClientRect = () => ({ top, bottom: top + 28, height: 28, left: 0, right: 240, width: 240, x: 0, y: top, toJSON: () => ({}) });
}

/** A DataTransfer good enough for jsdom, whose types follow what was set. */
export function transfer() {
  const data = new Map<string, string>();
  return {
    data,
    get types() {
      return [...data.keys()];
    },
    effectAllowed: "",
    dropEffect: "",
    setData: (type: string, value: string) => void data.set(type, value),
    getData: (type: string) => data.get(type) ?? "",
  };
}

/** A drag event at height `y` (jsdom has no DragEvent to carry it); false when the list took it. */
export function dragAt(kind: "dragOver" | "drop", target: HTMLElement, dataTransfer: object, y: number): boolean {
  const event = createEvent[kind](target, { dataTransfer });
  Object.defineProperty(event, "clientY", { value: y });
  return fireEvent(target, event);
}
