// Moving a project to the trash takes everything in it, so the window says
// what goes before it does: from the page's menu, a project's card or row, and
// the palette. The dialog (TrashProject.tsx) loads when a request is made.

import { create } from "zustand";

import type { NoteMeta } from "../../../lib/vault/types";
import { useWorkspace } from "../../workspace/store";
import { projectFolder } from "../../workspace/tree";
import { currentProject } from "../overview/open";

interface TrashRequestState {
  /** The dialog is wanted for the project whose page is at `path`; with null it asks which. */
  request: { path: string | null } | null;
  ask(path?: string | null): void;
  close(): void;
}

export const useTrashRequest = create<TrashRequestState>()((set) => ({
  request: null,
  ask: (path = null) => set({ request: { path } }),
  close: () => set({ request: null }),
}));

/** Asks before the project whose page is at `path` goes to the trash. */
export const askToTrash = (path?: string | null): void => useTrashRequest.getState().ask(path);

/** "Move to Trash" on a page: a page goes at once, with Undo; for a project the window first says what goes with it. */
export function movePageToTrash(note: Pick<NoteMeta, "path">): void {
  if (projectFolder(note.path)) askToTrash(note.path);
  else void useWorkspace.getState().trash(note.path);
}

/** The palette's "Move a project to the trash…": the project of where the person is, else the dialog asks which. */
export function trashCurrentProject(): void {
  const { place, notes } = useWorkspace.getState();
  askToTrash(currentProject(place, notes)?.path ?? null);
}
