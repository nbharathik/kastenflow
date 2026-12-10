// Keys the page editor uses, written for this system. A file of its own: the
// first window's sidebar and Home need it, and not the list of every command
// that catalog.ts reads.

import { isMac } from "./keymap";

/** Keys the page editor uses, written for this system: ⌘ and ⌥ on macOS. */
export function editorKeys(text: string): string {
  return isMac() ? text.replace(/Ctrl\+/g, "⌘").replace(/Alt\+/g, "⌥").replace(/Shift\+/g, "⇧") : text;
}
