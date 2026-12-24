// One section of a note: a heading and what follows it, up to the next
// heading of its rank or above. A `#` inside code is no heading.

import { inlineText } from "./readable";

export function sectionOf(markdown: string, heading: string): string | null {
  const wanted = heading.trim().toLowerCase();
  const lines = markdown.split(/\r?\n/);
  let fence: string | null = null;
  let start = -1;
  let rank = 0;
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]!;
    const mark = /^ {0,3}(`{3,}|~{3,})/.exec(line)?.[1];
    if (mark && (fence === null || mark.startsWith(fence))) {
      fence = fence === null ? mark : null;
      continue;
    }
    const match = fence === null ? /^ {0,3}(#{1,6})[ \t]+(.*?)[ \t#]*$/.exec(line.slice(0, 2000)) : null;
    if (!match) continue;
    if (start >= 0 && match[1]!.length <= rank) return lines.slice(start, i).join("\n").trimEnd();
    const text = match[2]!.trim().toLowerCase();
    if (start < 0 && (text === wanted || inlineText(text) === wanted)) [start, rank] = [i, match[1]!.length];
  }
  return start < 0 ? null : lines.slice(start).join("\n").trimEnd();
}
