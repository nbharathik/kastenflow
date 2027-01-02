// Moves of saved settings. Every setting is saved whenever one of them
// changes, so a new default does not reach the people who already use the
// app: they have the old one saved, whether they chose it or not. A move
// changes it for them once, at the first start of the version that brings
// the new default. What is chosen after that stays, the old value too.

import { readSaved, type Saved } from "./saved";

const KEY = "kasten.prefs.version";

/** The moves, oldest first. The version of the saved settings is how many
 * of them have run: add a new one at the end, and never take one out. */
const MOVES: readonly ((saved: Saved) => Saved)[] = [
  // A page picked in a view opens in full (it peeked in the center; whoever
  // had chosen a side peek keeps it), and "Open to the right" adds a tab.
  (saved) => ({ ...saved, ...(saved.peekMode === "center" && { peekMode: "full" }), rightReplaces: false }),
  // The status bar is a setting, off to begin with. Whoever had it keeps it.
  // Properties begin folded to one line: whoever never chose keeps "auto".
  (saved) => ({ propsFold: "auto", ...saved, statusBar: true }),
  // Slides stands among the sidebar's views. A list that is the usual one of
  // then gets it once; one that somebody arranged stays as it is.
  (saved) => (String(saved.navPinned) === "inbox,journal,tasks,calendar" ? { ...saved, navPinned: ["inbox", "journal", "tasks", "calendar", "slides"] } : saved),
  // Projects and pages stand in one section of the sidebar, "Pages", where the
  // projects stood. It is folded or off where both were.
  (saved) => ({
    ...saved,
    ...(Array.isArray(saved.sidebarSections) && { sidebarSections: inOne(saved.sidebarSections, false) }),
    ...(Array.isArray(saved.sidebarOff) && { sidebarOff: inOne(saved.sidebarOff, true) }),
    ...(Array.isArray(saved.foldedSections) && { foldedSections: inOne(saved.foldedSections, true) }),
  }),
];

/** A saved list of sections with "Pages" in the place of "Projects"; with `both`, only if it named the two of them. */
function inOne(sections: readonly unknown[], both: boolean): unknown[] {
  if (!sections.includes("Projects")) return both ? sections.filter((id) => id !== "Pages") : [...sections];
  const goes = both && !sections.includes("Pages");
  return sections.filter((id) => id !== "Pages").flatMap((id) => (id !== "Projects" ? [id] : goes ? [] : ["Pages"]));
}

/** What every version has kept of a window that was used: its tabs, and the
 * pages opened last. Versions before the first move saved no number. */
const USED = ["kasten.layout", "kasten.recent"];
const usedBefore = (): boolean => USED.some((key) => localStorage.getItem(key) !== null);

/** The settings saved under `key`, brought up to date: the moves they have
 * not had yet are made and saved. A window of the first start has nothing to
 * move: it starts with the defaults of today. One that was used before
 * without a change of its settings had the defaults of then, so its moves
 * begin with none. */
export function upToDate(key: string): Saved {
  const own = readSaved(key);
  const made = Number(localStorage.getItem(KEY)) || 0;
  if (made >= MOVES.length) return own ?? {};
  const saved = own ?? (made > 0 || usedBefore() ? {} : null);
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
