// Whose a key is while a terminal has the focus. As in other terminals, keys
// are the program's (Ctrl+W deletes a word, Ctrl+K a line), except a few:
// those that copy, paste, find and scroll here, and those that lead out to
// the rest of the window. Pure.

export type KeyAct = "copy" | "paste" | "find" | "larger" | "smaller" | "usual" | "clear" | "all" | "palette" | "newline";
/** What a key does here; or that it is the window's, or the program's. */
export type KeyFor = KeyAct | "window" | "program";

type Press = Pick<KeyboardEvent, "key" | "code" | "ctrlKey" | "metaKey" | "altKey" | "shiftKey">;

export interface KeyNow {
  mac: boolean;
  /** Text is picked in the terminal. */
  picked: boolean;
  /** An agent runs, which takes a new line from Shift+Enter. */
  agent: boolean;
  /** Nothing runs any more. */
  ended?: boolean;
}

const SIZES: Record<string, KeyAct> = { "=": "larger", "+": "larger", "-": "smaller", _: "smaller", "0": "usual" };

export function keyFor(event: Press, now: KeyNow): KeyFor {
  const whose = keyWhileRunning(event, now);
  // With no program left, its combinations are the window's again.
  return now.ended && whose === "program" && (event.ctrlKey || event.altKey) ? "window" : whose;
}

function keyWhileRunning(event: Press, { mac, picked, agent }: KeyNow): KeyFor {
  const { ctrlKey: ctrl, metaKey: meta, altKey: alt, shiftKey: shift } = event;
  const key = event.key.toLowerCase();
  // F6 and Shift+F6 go through the parts of the window: the way out, wherever you are.
  if (key === "f6" && !ctrl && !meta && !alt) return "window";
  if (key === "enter" && shift && !ctrl && !meta && !alt) return agent ? "newline" : "program";
  // The next tab and the one before.
  if (ctrl && !alt && !meta && (key === "tab" || ((key === "pageup" || key === "pagedown") && !shift))) return "window";
  // The key that shows and leaves the terminal, by its place where it types an accent.
  if (ctrl && !alt && !meta && !shift && (key === "`" || event.code === "Backquote")) return "window";
  if (mac) return meta ? withCommand(key, alt, shift) : "program";
  if (meta) return "window";
  if (!ctrl || alt) return shift && !ctrl && !alt && key === "insert" ? "paste" : "program";
  if (SIZES[key]) return SIZES[key];
  if (shift) {
    if (key === "c") return "copy";
    if (key === "v") return "paste";
    if (key === "f") return "find";
    if (key === "p" || key === "k") return "palette";
    // Ctrl+Shift with a letter reaches no program: the window's own keys go on.
    return key.length === 1 ? "window" : "program";
  }
  // Copies what is picked; with nothing picked it stops what runs.
  if (key === "c") return picked ? "copy" : "program";
  if (key === "v") return "paste";
  if (key === "insert") return picked ? "copy" : "program";
  if (key === ",") return "window";
  return "program";
}

/** On a Mac the programs have Ctrl, and Cmd is the window's. */
function withCommand(key: string, alt: boolean, shift: boolean): KeyFor {
  if (!alt && SIZES[key]) return SIZES[key];
  if (alt) return "window";
  if (shift) return key === "p" || key === "k" ? "palette" : key === "f" ? "find" : "window";
  if (key === "c") return "copy";
  if (key === "v") return "paste";
  if (key === "f") return "find";
  if (key === "k") return "clear";
  if (key === "a") return "all";
  return "window";
}

/** Text as it may be pasted: without control characters, save tabs and line breaks. One that ends the
 * paste early (`ESC [201~`) would have the rest count as typed, and web pages can put it on the clipboard. */
export const pasteable = (text: string): string => text.replace(/(?![\t\r\n])\p{Cc}/gu, "");

/** Whether pasting this deserves a question first: a line break, into a program that would run each line as it comes. */
export const pasteAsks = (text: string, bracketed: boolean): boolean => !bracketed && /[\r\n]/.test(text);
