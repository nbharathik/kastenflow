// Checklists said in characters, as notes apps and chats put them on the
// clipboard: `[x] milk` or `☑ milk` on lines of their own, with no list mark.

/** A box at the start of a line, and the space after it. */
export const BOX = /^\s*(\[[ xX\u00a0]\]|[☐☑☒✅])\ufe0f?\s+/u;

export const isTick = (box: string): boolean => /[xX☑☒✅]/u.test(box);

/** Text that is a checklist from its first line to its last, as Markdown's to-dos; any other text as it is. */
export function boxedLines(text: string): string {
  const lines = text.replace(/\r\n?/g, "\n").split("\n");
  if (!lines.every((line) => !line.trim() || BOX.test(line)) || !text.trim()) return text;
  return lines.map((line) => line.replace(BOX, (found, box: string) => `${/^\s*/.exec(found)![0]}- [${isTick(box) ? "x" : " "}] `)).join("\n");
}
