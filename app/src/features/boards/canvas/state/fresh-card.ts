// A new card nobody wrote on leaves nothing behind. Its note is a file from
// the start, as a card needs one, so taking the card back puts the note in
// the trash as well, and doing it again brings both back. The same goes for a
// new card that is left as it was made: with no title, no words and nothing
// done to it on the board. A note with so much as a letter in it stays.

import type { NoteFile } from "../../../../lib/vault/types";
import type { BoardController } from "./controller";
import type { Beside } from "./history";

/** What happens to the note of a new card as its step is undone and redone. */
export function besideNewCard(board: BoardController, note: NoteFile): Beside {
  let trashed: string | null = null;
  return {
    async undone() {
      const { fresh } = board.deps;
      const path = note.meta.path;
      board.store.setState({ fresh: null });
      // Another card on this board may show the same note.
      if (!fresh || board.doc.nodes.some((n) => n.file === path)) return;
      if (await fresh.untouched(note)) trashed = await fresh.putAway(note);
    },
    async redone() {
      const from = trashed;
      trashed = null;
      return from === null || !board.deps.fresh || (await board.deps.fresh.bringBack(from, note));
    },
  };
}

/** Whether the new card is still being looked at: chosen, or about to be written in. */
function attended(board: BoardController, id: string): boolean {
  const { nodes, focusCard } = board.store.getState();
  return focusCard?.id === id || Boolean(nodes.find((n) => n.id === id)?.selected);
}

/** Watches for a new card to be left, and takes it away when nobody wrote on it. */
export function watchFreshCard(board: BoardController): () => void {
  let asking: string | null = null;
  const leave = async (id: string, note: NoteFile, group: string) => {
    const untouched = (await board.deps.fresh?.untouched(note)) ?? false;
    // Come back to meanwhile.
    if (attended(board, id)) return;
    if (untouched) await board.takeBack(group);
    if (board.store.getState().fresh?.id === id) board.store.setState({ fresh: null });
  };
  return board.store.subscribe(({ fresh, moving }) => {
    if (!fresh || moving || asking === fresh.id || attended(board, fresh.id)) return;
    asking = fresh.id;
    void leave(fresh.id, fresh.note, fresh.group).finally(() => (asking = null));
  });
}
