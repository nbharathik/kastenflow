// How a captured text becomes a card's title and body, by the desktop app's
// rule: the first line is the title and the other lines the body, so nothing
// appears twice. A first line that would lose something as a title (a to-do's
// box, a link's address, code) stays in the body, and the title only names it.

import { readable } from "../core/readable";

const LONGEST = 80;
const EMPTY = "Quick note";

export function splitCapture(text: string): { title: string; body: string } {
  const lines = text.split(/\r\n?|\n/);
  const at = lines.findIndex((line) => line.trim() !== "");
  if (at < 0) return { title: EMPTY, body: "" };
  const first = lines[at]!.trim();
  const whole = bodyOf(lines.slice(at));
  const shown = readable(first);
  if (!shown || !isPlain(first)) return { title: titleText(label(shown || EMPTY)), body: whole };
  const rest = bodyOf(lines.slice(at + 1));
  if ([...shown].length <= LONGEST) return { title: titleText(headline(shown)), body: rest };
  // A long first line of plain text: its first sentence, if short, is the title, and what follows it opens the body.
  const end = first === shown ? firstSentence(first) : 0;
  if (end > 0) return { title: titleText(headline(first.slice(0, end).trim())), body: `${first.slice(end).trim()}\n${rest}` };
  return { title: titleText(label(shown)), body: whole };
}

/** A title may not hold what a `[[link]]` to it could not. */
const titleText = (text: string): string => text.replace(/[[\]|]/g, "").replace(/\s+/g, " ").trim() || EMPTY;

/** Without one closing full stop, as headlines go; "?", "!" and dots of omission stay. */
const headline = (text: string): string => (text.endsWith(".") && !text.endsWith("..") ? text.slice(0, -1).trimEnd() : text);

function bodyOf(lines: string[]): string {
  const start = lines.findIndex((line) => line.trim() !== "");
  const text = start < 0 ? "" : lines.slice(start).join("\n").trimEnd();
  return text && `${text}\n`;
}

/** Prose or a heading, perhaps with emphasis: a line whose text a title keeps whole. */
function isPlain(line: string): boolean {
  const block = /^(?:[-*+>|<`~$!]|\d+[.)] )/.test(line);
  const emphasis = line.startsWith("**") || (line.startsWith("*") && !line.startsWith("* "));
  return (!block || emphasis) && !/[[`$<|^]|https?:\/\//.test(line);
}

/** Just past the first sentence, when it ends within a title's length; 0 when none does. "Dr." and "e.g." end no sentence. */
function firstSentence(line: string): number {
  const start = [...line].slice(0, LONGEST).join("");
  for (const match of start.matchAll(/[.!?]/g)) {
    if (line[match.index + 1] !== " ") continue;
    const before = line.slice(0, match.index);
    const word = before.slice(before.lastIndexOf(" ") + 1);
    const short = [...word].length <= 2 || word.includes(".") || ["etc", "vs", "approx"].includes(word);
    if (!short && before.split(/\s+/).filter(Boolean).length >= 3) return match.index + 1;
  }
  return 0;
}

function label(text: string): string {
  const signs = [...text];
  if (signs.length <= LONGEST) return text;
  const cut = signs.slice(0, LONGEST).join("");
  const space = cut.lastIndexOf(" ");
  return `${(space > LONGEST / 2 ? cut.slice(0, space) : cut).replace(/[ ,;:-]+$/, "")}…`;
}
