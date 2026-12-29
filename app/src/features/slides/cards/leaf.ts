// Leafing through a deck beside its list: which deck is open there, and for which list, which has the focus back when it closes.

import { create } from "zustand";

import type { ListKeys } from "../../../ui/useListKeys";

export const useLeaf = create<{ path: string | null; keys: ListKeys | null }>()(() => ({ path: null, keys: null }));

/** Opens the deck large beside the list whose keys these are, or closes it when it is there already. */
export function leafThrough(path: string | undefined, keys: ListKeys): void {
  const now = useLeaf.getState();
  if (path === undefined || (now.path === path && now.keys === keys)) return closeLeaf();
  useLeaf.setState({ path, keys });
}

export function closeLeaf(focus = true): void {
  const { keys } = useLeaf.getState();
  useLeaf.setState({ path: null, keys: null });
  if (focus) keys?.focus();
}
