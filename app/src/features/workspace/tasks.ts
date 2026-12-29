// To-dos across the vault: every `- [ ] task` line in a note's body, and
// changing the words of one. Ticking is the core's (`setTask` of the vault
// client), as a to-do that repeats writes its next one with it.

export interface Task {
  /** Line number in the body, from 0. */
  line: number;
  done: boolean;
  text: string;
  /** Leading spaces, for nested tasks. */
  depth: number;
}

const TASK = /^(\s*)(?:[-*+]|\d+[.)])\s+\[([ xX])\]\s+(.*)$/;
const TASK_HEAD = /^\s*(?:[-*+]|\d+[.)])\s+\[[ xX]\]\s+/;
/** A box with nothing after it: nothing to do yet. Some editors write an empty line as `<br />`. */
const EMPTY = /^(?:<br\s*\/?>)?$/;
const FENCE = /^\s*(```|~~~)/;

export function tasksIn(body: string): Task[] {
  const out: Task[] = [];
  let fence: string | null = null;
  body.split(/\r?\n/).forEach((line, i) => {
    const open = FENCE.exec(line)?.[1];
    if (open) fence = fence === null ? open : fence === open ? null : fence;
    if (fence !== null || open) return;
    const match = TASK.exec(line);
    if (match && !EMPTY.test(match[3]!.trim())) out.push({ line: i, done: match[2] !== " ", text: match[3]!.trim(), depth: Math.floor(match[1]!.replace(/\t/g, "  ").length / 2) });
  });
  return out;
}

/** `body` with the words of `task` changed to `text`, or null when that line
 * is no longer the same task. Every other byte stays. */
export function setTaskText(body: string, task: Task, text: string): string | null {
  const lines = body.split(/(?<=\n)/);
  const line = lines[task.line];
  if (line === undefined) return null;
  const match = TASK.exec(line.replace(/\r?\n$/, ""));
  if (!match || match[3]!.trim() !== task.text) return null;
  const from = line.length - line.replace(TASK_HEAD, "").length;
  lines[task.line] = line.slice(0, from) + text + line.slice(from + task.text.length);
  return lines.join("");
}
