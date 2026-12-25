// What the line at the top of Home will do with what is typed in it: a line
// that starts with "[]" or "[ ]" is a to-do, everything else a thought for the
// Inbox. Pure, so that the hint, the chip and Enter say and do the same.

import { readTodoLine, type TodoLine } from "../../lib/todo-line";

export type TypedLine = { kind: "note"; markdown: string } | { kind: "todo"; todo: TodoLine };

/** An empty check box in front, with or without a list's dash. "[](" begins a link. */
const BOX = /^\s*(?:[-*+]\s+)?\[ ?\](?!\()\s*/;

interface TypedOptions {
  now?: Date;
  weekStart?: number;
  /** The day at the end was turned down: its words stay words. */
  plain?: boolean;
}

export function readTyped(typed: string, { plain = false, ...when }: TypedOptions = {}): TypedLine {
  const box = BOX.exec(typed);
  // More than one line is something written, whatever it begins with.
  if (!box || typed.trim().includes("\n")) return { kind: "note", markdown: typed.trim() };
  const words = typed.slice(box[0].length).trim();
  return { kind: "todo", todo: plain ? { text: words, day: null, time: null, at: words.length } : readTodoLine(words, when) };
}
