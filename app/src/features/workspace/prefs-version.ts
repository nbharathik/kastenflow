// Moves of saved settings. Every setting is saved whenever one of them
// changes, so a new default does not reach the people who already use the
// app: they have the old one saved, whether they chose it or not. A move
// changes it for them once, at the first start of the version that brings
// the new default. What is chosen after that stays, the old value too.

/** The settings as they were saved: what they hold is not checked yet. */
export type Saved = Record<string, unknown>;

const KEY = "kasten.prefs.version";

/** The moves, oldest first. The version of the saved settings is how many
 * of them have run: add a new one at the end, and never take one out. */
const MOVES: readonly ((saved: Saved) => Saved)[] = [
  // A page picked in a view opens in full (it peeked in the center; whoever
  // had chosen a side peek keeps it), and "Open to the right" adds a tab.
  (saved) => ({ ...saved, ...(saved.peekMode === "center" && { peekMode: "full" }), rightReplaces: false }),
];

/** What is saved under `key`; null for nothing, or something broken. */
function read(key: string): Saved | null {
  try {
    const saved = JSON.parse(localStorage.getItem(key) ?? "null") as unknown;
    return saved && typeof saved === "object" ? (saved as Saved) : null;
  } catch {
    return null;
  }
}

/** The settings saved under `key`, brought up to date: the moves they have
 * not had yet are made and saved. A window without saved settings has
 * nothing to move: it starts with the defaults of today. */
export function upToDate(key: string): Saved {
  const saved = read(key);
  const made = Number(localStorage.getItem(KEY)) || 0;
  if (made >= MOVES.length) return saved ?? {};
  const moved = saved && MOVES.slice(made).reduce((settings, move) => move(settings), saved);
  try {
    // The settings first: if they cannot be saved, the moves are made again next time.
    if (moved) localStorage.setItem(key, JSON.stringify(moved));
    localStorage.setItem(KEY, String(MOVES.length));
  } catch {
    // Storage is full: this window still starts with the moved settings.
  }
  return moved ?? {};
}
