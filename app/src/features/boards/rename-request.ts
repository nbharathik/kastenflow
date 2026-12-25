// Asking for the "Rename whiteboard" dialog: from a board's tile, its menus
// and the palette. The dialog (RenameBoard.tsx) loads when a request is made.

import { create } from "zustand";

interface RenameBoardState {
  /** The board to rename; null while the dialog is closed. */
  request: { path: string; title: string } | null;
  close(): void;
}

export const useRenameBoard = create<RenameBoardState>()((set) => ({
  request: null,
  close: () => set({ request: null }),
}));

/** Asks for the new title of the board at `path`. */
export const askBoardTitle = (path: string, title: string): void => useRenameBoard.setState({ request: { path, title } });
