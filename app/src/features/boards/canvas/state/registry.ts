// One controller per board path, shared by the tab and by every page that
// shows the board, so the undo history survives a remount (a tab switch, a
// page embed that scrolls away and back) and a while on other boards. The
// last ones nobody shows any more are kept for as long as the app is open;
// the one left longest ago makes room. Keyed by path, so two boards are never mixed: a renamed board is a
// new path (rekeyBoard drops the old key at once). While it is held, what is
// typed on it is saved with everything else that is open.

import { registerWriter } from "../../../workspace/page/open-page";
import { saveStates } from "../../../workspace/page/save-state";
import type { BoardController } from "./controller";

/** How many boards that nobody shows keep their controller, and with it their undo. */
export const KEPT = 10;

interface Entry {
  board: Promise<BoardController>;
  users: number;
  owner: object;
  /** Takes it from what is saved with everything open. */
  forget: () => void;
  /** Whether something on it is not in its file: then it is held on to, so that the board shows it when it is opened again. */
  unsaved: () => boolean;
}

/** The ones in nobody's hands are in the order they were let go of, the oldest first. */
const entries = new Map<string, Entry>();

/** Lets go of the controller held for `path`: the next one to open the board makes its own. */
function drop(path: string, entry: Entry): void {
  if (entries.get(path) === entry) entries.delete(path);
  entry.forget();
}

/** Lets go of the boards left longest ago, down to `KEPT`, and of those of another vault. What is not saved is never dropped. */
function trim(owner: object): void {
  const idle = [...entries].filter(([, entry]) => entry.users === 0 && !entry.unsaved());
  const others = idle.filter(([, entry]) => entry.owner !== owner);
  const mine = idle.filter(([, entry]) => entry.owner === owner);
  for (const [path, entry] of [...others, ...mine.slice(0, Math.max(0, mine.length - KEPT))]) drop(path, entry);
}

export interface Lease {
  /** The shared controller; rejects when the board could not be read. */
  board: Promise<BoardController>;
  /** Lets go. Safe to call twice. */
  release(): void;
}

/** Takes a share of the controller for `path`, making it with `load` when none is held. */
export function leaseBoard(path: string, load: () => Promise<BoardController>, owner: object = entries): Lease {
  let entry = entries.get(path);
  // Another vault (a different client) never shares a controller.
  if (entry && entry.owner !== owner) {
    drop(path, entry);
    entry = undefined;
  }
  if (!entry) {
    const made: Entry = { board: load(), users: 0, owner, forget: () => {}, unsaved: () => false };
    made.board.then(
      (board) => {
        if (entries.get(path) !== made) return;
        const writer = registerWriter({ file: () => ({ path, title: board.title }), flush: () => board.flush(), unsaved: () => board.unsaved, words: () => board.words.text() || null });
        const states = saveStates(() => path);
        board.onSaving = () => states.say(board.saving);
        made.unsaved = () => board.unsaved;
        made.forget = () => {
          writer();
          board.onSaving = () => {};
          states.end();
        };
      },
      () => {
        if (entries.get(path) === made) entries.delete(path);
      },
    );
    entries.set(path, made);
    entry = made;
  }
  const held = entry;
  held.users++;
  let done = false;
  return {
    board: held.board,
    release() {
      if (done) return;
      done = true;
      held.users--;
      if (held.users > 0 || entries.get(path) !== held) return;
      // The latest to be left goes last.
      entries.delete(path);
      entries.set(path, held);
      trim(owner);
    },
  };
}

/** The board at `path` was renamed or moved: nothing new is given the old key's controller. */
export function rekeyBoard(from: string): void {
  const entry = entries.get(from);
  if (entry) drop(from, entry);
}

/** How many controllers are held (for tests). */
export const heldBoards = (): number => entries.size;
