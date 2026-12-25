// Taking a board's words out of it: its outline, copied to the clipboard as
// Markdown. Nothing is written to the vault.

import { linkFor } from "../../../workspace/links";
import { noteAt } from "../../../workspace/tree";
import { boardOutline, leftOut } from "../model/outline-export";
import type { BoardController } from "./controller";

/** Copies the board as an outline and says so (or says it could not). */
export function copyOutline(board: BoardController): Promise<void> | undefined {
  const notes = board.deps.notes();
  const outline = boardOutline(board.doc.title, board.doc.nodes, (file, title) => {
    const meta = noteAt(notes, file);
    return meta ? linkFor(meta, notes) : `[[${file.replace(/\.(md|canvas)$/, "")}${title ? `|${title}` : ""}]]`;
  }, board.doc.edges);
  const missing = leftOut(outline);
  return navigator.clipboard?.writeText(outline.text).then(
    () => board.deps.toast(missing ? `Copied the board as an outline; ${missing}` : "Copied the board as an outline"),
    () => board.deps.toast("The outline could not be copied", "failed"),
  );
}
