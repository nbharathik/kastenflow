// Keeping an open board in step with the vault: when its file changes on
// disk (an agent added cards, a sync, the app's own writes coming back) it
// is read again, and when a note on it leaves the notes list (trashed, or
// renamed, which moves the card with it) or comes back to it (restored) too:
// a card still marked missing has no note to open, size or put in the trash.

import { useEffect } from "react";

import { useWorkspace } from "../../../workspace/store";
import { noteAt } from "../../../workspace/tree";
import { onBoardFiles } from "../../events";
import type { BoardController } from "../state/controller";
import { isPagePath } from "../../../../lib/vault/note-name";

export function useBoardSync(board: BoardController): void {
  useEffect(() => {
    return onBoardFiles((paths) => void (paths.includes(board.path) && board.refresh()));
  }, [board]);

  const notes = useWorkspace((s) => s.notes);
  useEffect(() => {
    const other = board.doc.nodes.some((n) => n.kind === "file" && n.file !== undefined && isPagePath(n.file) && Boolean(n.missing) === Boolean(noteAt(notes, n.file)));
    if (!other) return;
    const timer = setTimeout(() => void board.refresh(), 250);
    return () => clearTimeout(timer);
  }, [board, notes]);
}
