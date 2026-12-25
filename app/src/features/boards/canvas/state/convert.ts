// Stickies that become notes or to-dos, and notes that become stickies: one
// step, one undo. The core makes the notes (engine/board_notes.rs) and each
// thing keeps its place, its colour and its connections.

import { isNoteCard } from "../toolbar/selection-actions";
import type { BoardController } from "./controller";
import { selectedIds } from "./gestures";
import { select } from "./store";

/** Whether a thing on the board has words a note can be made of. */
function hasWords(board: BoardController, id: string): boolean {
  const node = board.node(id);
  return node?.kind === "text" && !node.draw && Boolean(node.text?.trim());
}

const isCard = (board: BoardController, id: string) => {
  const node = board.node(id);
  return Boolean(node && isNoteCard(node));
};

/** The stickies among `ids`, by default of what is selected. */
export const stickiesOf = (board: BoardController, ids = selectedIds(board)) => ids.filter((id) => hasWords(board, id));

const SLOW_MS = 1000;

async function turn(board: BoardController, ids: string[], change: { kind: "note"; todo?: boolean } | { kind: "unnote" }, said: string): Promise<void> {
  board.store.setState({ menu: null });
  if (ids.length === 0) return;
  // Words of an open field go first, so the note has them.
  await board.flush();
  // The file did not take them, which was said: the note would be made of the old ones.
  if (ids.some((id) => board.words.ids.has(id))) return;
  // Each note is a file of its own: many can take a while, and then it says so.
  const waiting = setTimeout(() => board.deps.toast(change.kind === "note" ? `Making ${ids.length} notes…` : `Making ${ids.length} stickies…`), SLOW_MS);
  const applied = await board.commit([{ ...change, ids }]).finally(() => clearTimeout(waiting));
  if (!applied) return;
  select(board.store, ids);
  const step = board.history.last;
  const fits = () => board.history.last === step;
  board.deps.toast(said, { label: "Undo", run: async () => (fits() ? board.undo().then(() => true) : false), fits });
  // The new notes are in the lists at once.
  await board.deps.refresh?.();
}

const count = (n: number, one: string, many: string) => (n === 1 ? one : `${n} ${many}`);

/** Each sticky a note, where it stands. */
export function makeNotes(board: BoardController, ids?: string[]): Promise<void> {
  const those = stickiesOf(board, ids);
  return turn(board, those, { kind: "note" }, `Made ${count(those.length, "a note", "notes")}`);
}

/** Each sticky a note that holds a to-do, so it is in the to-do lists. */
export function makeTodos(board: BoardController, ids?: string[]): Promise<void> {
  const those = stickiesOf(board, ids);
  return turn(board, those, { kind: "note", todo: true }, `Made ${count(those.length, "a to-do", "to-dos")}`);
}

/** Each card a sticky with the note's words. The notes stay in the vault. */
export function makeStickies(board: BoardController, ids = selectedIds(board)): Promise<void> {
  const those = ids.filter((id) => isCard(board, id));
  return turn(board, those, { kind: "unnote" }, `${count(those.length, "A card is a sticky", "cards are stickies")} now. The ${those.length === 1 ? "note stays" : "notes stay"} in your vault`);
}

/** The key for it: stickies become notes, and with none picked, notes become stickies. */
export function turnOver(board: BoardController): boolean {
  const ids = selectedIds(board);
  if (stickiesOf(board, ids).length > 0) void makeNotes(board, ids);
  else if (ids.some((id) => isCard(board, id))) void makeStickies(board, ids);
  else return false;
  return true;
}
