// Renaming a tag reaches every note that carries it, so the window says what
// follows before it is done: from the tag's own menu and from the palette. The
// dialog (RenameTag.tsx) loads when it is asked for.

import { create } from "zustand";

import { useWorkspace } from "../../workspace/store";

interface RenameRequest {
  /** The dialog is wanted for this tag; with null it asks which. */
  request: { tag: string | null } | null;
  ask(tag: string | null): void;
  close(): void;
}

export const useRenameRequest = create<RenameRequest>()((set) => ({
  request: null,
  ask: (tag) => set({ request: { tag } }),
  close: () => set({ request: null }),
}));

export const askToRename = (tag: string | null): void => useRenameRequest.getState().ask(tag);

/** The palette's "Rename or merge a tag…": the tag in front, else the dialog asks which. */
export function renameTagInFront(): void {
  const { place } = useWorkspace.getState();
  askToRename(place.view === "tags" && place.path ? place.path.replace(/^#/, "") : null);
}
