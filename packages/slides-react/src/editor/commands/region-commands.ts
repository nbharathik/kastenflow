import { editorOf, lastEditorRoot } from "../focus/home.ts";
import { moveToRegion } from "./regions.ts";
import type { Command, CommandContext } from "./types.ts";

/** Whether a text box (or a table cell) is open for writing: F6 is left alone there, as the words are the focus. */
const writing = ({ editing }: { editing: unknown }): boolean => editing !== null;

const go = (back: boolean) => (_context: CommandContext): void => {
  const root = editorOf(document.activeElement) ?? lastEditorRoot();
  if (root) moveToRegion(root, back);
};

/**
 * The way out of the slide for the keyboard: Tab there cycles the objects, so F6 and Shift+F6 move between the toolbar, the filmstrip, the slide,
 * the notes and the side panel. A function key is never typing, so they work from the notes field too.
 */
export const regionCommands: Command[] = [
  { id: "view.next-region", label: "Go to the next part of the editor", keys: ["F6"], scope: "global", inFields: true, enabled: (state) => !writing(state), run: go(false) },
  { id: "view.previous-region", label: "Go to the previous part of the editor", keys: ["Shift+F6"], scope: "global", inFields: true, enabled: (state) => !writing(state), run: go(true) },
];
