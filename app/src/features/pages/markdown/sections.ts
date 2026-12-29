// A heading's section of a note, for `![[Title#Heading]]` embeds: the heading
// and what follows it, up to the next heading at the same level or above.
// Fenced code is skipped, so a `#` comment in a code block is not a heading.
// `![[Title#^name]]` is the one block of that name (block-names.ts).

import { blockOf, withoutName } from "./block-names";

const HEADING = /^ {0,3}(#{1,6})[ \t]+(.*?)[ \t#]*$/;
const FENCE = /^ {0,3}(`{3,}|~{3,})/;

/** The section under `heading` (matched without regard to case), or the block
 * called so when it is a `^name`; null when the note has neither. */
export function sectionOf(markdown: string, heading: string): string | null {
  if (heading.trim().startsWith("^")) return blockOf(markdown, heading, (_line, at) => sectionFrom(markdown, (_text, i) => i === at));
  const wanted = heading.trim().toLowerCase();
  return sectionFrom(markdown, (text) => text.toLowerCase() === wanted);
}

/** The section under the first heading that `is` it, by its text without its name, or by its line. */
function sectionFrom(markdown: string, is: (text: string, line: number) => boolean): string | null {
  const lines = markdown.split(/\r?\n/);
  let fence: string | null = null;
  let start = -1;
  let level = 0;
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]!;
    const open = FENCE.exec(line)?.[1];
    if (open && (fence === null || (open[0] === fence[0] && open.length >= fence.length))) {
      fence = fence === null ? open : null;
      continue;
    }
    if (fence !== null) continue;
    const match = HEADING.exec(line);
    if (!match) continue;
    const depth = match[1]!.length;
    if (start >= 0 && depth <= level) return lines.slice(start, i).join("\n").trimEnd();
    if (start < 0 && is(withoutName(match[2]!).trim(), i)) {
      start = i;
      level = depth;
      lines[i] = withoutName(line);
    }
  }
  return start < 0 ? null : lines.slice(start).join("\n").trimEnd();
}
