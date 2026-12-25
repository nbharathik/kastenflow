// Asking for the "Save as a picture" dialog, from a board's More menu or its
// right-click menu. The dialog and all that draws load when it opens.

import { create } from "zustand";

import type { BoardController } from "../controller";
import { selectedIds } from "../gestures";
import type { Part } from "./part";

interface Asked {
  board: BoardController;
  part: Part;
}

export const usePictureDialog = create<{ asked: Asked | null }>()(() => ({ asked: null }));

/** Opens the dialog, on what is picked when something is. */
export function openExport(board: BoardController): void {
  const ids = selectedIds(board);
  const only = ids.length === 1 ? board.node(ids[0]!) : undefined;
  const part: Part = only?.kind === "group" ? { of: "section", id: only.id } : ids.length > 0 ? { of: "picked", ids } : { of: "all" };
  usePictureDialog.setState({ asked: { board, part } });
}

export const closeExport = (): void => usePictureDialog.setState({ asked: null });
