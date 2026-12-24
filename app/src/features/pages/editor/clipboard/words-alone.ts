import type { EditorView } from "@milkdown/kit/prose/view";

/** Whether the paste going on was asked for with Ctrl+Shift+V: the words alone, without their look. Shift+Insert is an ordinary paste. */
export function wordsAlone(view: EditorView): boolean {
  const { input } = view as unknown as { input: { shiftKey: boolean; lastKeyCode: number | null } };
  return input.shiftKey && input.lastKeyCode !== 45;
}
