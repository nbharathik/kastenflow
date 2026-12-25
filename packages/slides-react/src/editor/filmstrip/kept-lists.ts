// How the lists of slides were left, for as long as the editor's window lives: going to the grid and back, or making way for a panel in a
// narrow window, takes a list off the page, and it comes back as it was. Where the filmstrip is scrolled is the window's own (`ui.memory`).

import type { EditorUi } from "../ui-state.ts";

interface KeptLists {
  /** The sections folded away in the filmstrip, by the slide each starts at. */
  folded: ReadonlySet<string>;
  /** The tag whose slides alone are listed. */
  only: string | null;
  /** How far the grid is scrolled. */
  gridScroll: number;
}

const kept = new WeakMap<EditorUi, KeptLists>();

export function keptLists(ui: EditorUi): KeptLists {
  let lists = kept.get(ui);
  if (!lists) {
    lists = { folded: new Set(), only: null, gridScroll: 0 };
    kept.set(ui, lists);
  }
  return lists;
}
