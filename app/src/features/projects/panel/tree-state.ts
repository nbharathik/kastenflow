// Which pages of the overview's page tree are open, for as long as the window
// is. Moving to another page of the project draws the overview anew: the tree
// stands as it was, and takes the keys back when they opened that page.

import { create } from "zustand";

export const useTreeOpen = create<{ open: ReadonlySet<string> }>()(() => ({ open: new Set() }));

export function setTreeOpen(paths: readonly string[], open: boolean): void {
  const now = useTreeOpen.getState().open;
  if (paths.every((path) => now.has(path) === open)) return;
  const next = new Set(now);
  for (const path of paths) {
    if (open) next.add(path);
    else next.delete(path);
  }
  useTreeOpen.setState({ open: next });
}

/** How long a page may take to open for the keys to go on in the tree. */
const BACK_MS = 4000;
let back: { path: string; until: number } | null = null;

/** The keys opened `path` from the tree. */
export const comeBackAt = (path: string): void => void (back = { path, until: Date.now() + BACK_MS });

/** Whether the tree, drawn anew beside `path`, takes the keys; asked once. */
export function comesBack(path: string | null): boolean {
  const yes = back !== null && back.path === path && Date.now() < back.until;
  if (yes) back = null;
  return yes;
}
