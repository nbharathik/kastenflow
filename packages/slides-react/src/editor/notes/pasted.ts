// Words pasted into the notes. The browser puts text into a box a line at a time, each line slower than the one before it: a thousand
// of them hold the window for a minute. So a text of many lines is written out as blocks first, and they go in at once. Either way it is
// one step of undo.

/** Up to this many lines go in as text, which fits itself best to the line the caret is in. */
const FEW_LINES = 40;

const escaped = (text: string): string => text.replaceAll("&", "&amp;").replaceAll("<", "&lt;");

/** `lines` as the blocks of what the caret is in: the items of a list, a block of code, or paragraphs. */
export function asBlocks(lines: readonly string[], place: "li" | "pre" | "p"): string {
  if (place === "pre") return `<pre>${lines.map(escaped).join("\n")}</pre>`;
  // An empty line between items is no item.
  const shown = place === "li" ? lines.filter((line) => line.trim() !== "") : lines;
  return shown.map((line) => `<${place}>${escaped(line) || "<br>"}</${place}>`).join("");
}

/** Puts `text` where the caret is: the words alone, which take the notes' own styles. */
export function insertWords(text: string): void {
  const lines = text.replace(/\r\n?/g, "\n").split("\n");
  if (lines.length <= FEW_LINES) {
    document.execCommand?.("insertText", false, text);
    return;
  }
  const at = document.getSelection()?.anchorNode;
  const inside = at instanceof Element ? at : at?.parentElement;
  document.execCommand?.("insertHTML", false, asBlocks(lines, (inside?.closest("li, pre")?.localName as "li" | "pre" | undefined) ?? "p"));
}
