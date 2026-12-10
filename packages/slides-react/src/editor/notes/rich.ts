// Styles for the speaker notes box, which is written in like a page: the browser's own editing commands, so the typing and the
// styles share one undo in the box. What it makes is read back into Markdown by `to-markdown.ts`.

import type { Style } from "./format.ts";

/** The command of the browser's editing for each style; highlight and heading are done here. */
const COMMANDS: Partial<Record<Style, string>> = { bold: "bold", italic: "italic", strike: "strikeThrough", bullets: "insertUnorderedList", numbers: "insertOrderedList" };

/** The element named `tag` at or above `node`, inside `root`. */
function above(node: Node | null, tag: string, root: HTMLElement): HTMLElement | null {
  for (let at: Node | null = node; at && at !== root; at = at.parentNode) if (at instanceof HTMLElement && at.tagName === tag) return at;
  return null;
}

/** The selection, when it is in `root`. */
function rangeIn(root: HTMLElement): Range | null {
  const picked = root.ownerDocument.getSelection();
  if (!picked || picked.rangeCount === 0) return null;
  const range = picked.getRangeAt(0);
  return root.contains(range.commonAncestorContainer) ? range : null;
}

/** Highlight: the words picked go in a mark, or out of the one the caret is in. */
function highlight(root: HTMLElement): void {
  const range = rangeIn(root);
  if (!range) return;
  const inside = above(range.startContainer, "MARK", root);
  if (inside) {
    inside.replaceWith(...inside.childNodes);
    return;
  }
  if (range.collapsed) return;
  const mark = root.ownerDocument.createElement("mark");
  mark.append(range.extractContents());
  range.insertNode(mark);
  const picked = root.ownerDocument.getSelection();
  const again = root.ownerDocument.createRange();
  again.selectNodeContents(mark);
  picked?.removeAllRanges();
  picked?.addRange(again);
}

/** The block the caret is in, as the browser names it ("h3", "p"…). */
const blockNow = (doc: Document): string => String(doc.queryCommandValue?.("formatBlock") ?? "").toLowerCase();

/** Puts a style on the words picked in `root` (or takes it off), the way a page does. */
export function applyRich(root: HTMLElement, style: Style): void {
  const doc = root.ownerDocument;
  root.focus({ preventScroll: true });
  if (style === "highlight") highlight(root);
  else if (style === "heading") doc.execCommand("formatBlock", false, blockNow(doc) === "h3" ? "p" : "h3");
  else {
    const command = COMMANDS[style];
    if (command) doc.execCommand(command, false);
  }
}

/** Words typed between Markdown marks, closed by the key just pressed, and the element they become. */
const INLINE: { pattern: RegExp; tag: string }[] = [
  { pattern: /\*\*([^*\s](?:[^*]*[^*\s])?)\*\*$/, tag: "strong" },
  { pattern: /__([^_\s](?:[^_]*[^_\s])?)__$/, tag: "strong" },
  { pattern: /~~([^~\s](?:[^~]*[^~\s])?)~~$/, tag: "s" },
  { pattern: /==([^=\s](?:[^=]*[^=\s])?)==$/, tag: "mark" },
  { pattern: /`([^`]+)`$/, tag: "code" },
  { pattern: /(?<![*\w])\*([^*\s](?:[^*]*[^*\s])?)\*$/, tag: "em" },
  { pattern: /(?<![_\w])_([^_\s](?:[^_]*[^_\s])?)_$/, tag: "em" },
];

/**
 * The closing mark of `**bold**`, `*italic*`, `~~strike~~`, `==highlight==` or `` `code` `` just typed in `root`: the words take
 * the style and the marks go, as on a page. Answers whether it did.
 */
export function inlineShortcut(root: HTMLElement): boolean {
  const range = rangeIn(root);
  if (!range || !range.collapsed || !(range.startContainer instanceof Text)) return false;
  if (above(range.startContainer, "CODE", root) || above(range.startContainer, "PRE", root)) return false;
  const node = range.startContainer;
  const before = node.data.slice(0, range.startOffset).replaceAll("​", "");
  if (!"*_~=`".includes(before.at(-1) ?? "")) return false;
  for (const { pattern, tag } of INLINE) {
    const found = pattern.exec(before);
    if (!found) continue;
    const doc = root.ownerDocument;
    // The marks and words typed, all in this text node.
    const typed = found[0].length;
    const raw = node.data.slice(0, range.startOffset);
    let from = raw.length;
    for (let left = typed; left > 0 && from > 0; from--) if (raw[from - 1] !== "​") left--;
    const element = doc.createElement(tag);
    element.textContent = found[1] ?? "";
    const after = doc.createTextNode("​");
    const rest = node.splitText(range.startOffset);
    node.data = node.data.slice(0, from);
    rest.before(element, after);
    const picked = doc.getSelection();
    const caret = doc.createRange();
    caret.setStart(after, 1);
    picked?.removeAllRanges();
    picked?.addRange(caret);
    return true;
  }
  return false;
}

/** What typing at the start of a line turns it into, as on a page: `- ` a list, `1. ` a numbered one, `# ` a heading, `> ` a quote. */
const SHORTCUTS: Record<string, () => [string, string?]> = {
  "-": () => ["insertUnorderedList"],
  "*": () => ["insertUnorderedList"],
  "1.": () => ["insertOrderedList"],
  "#": () => ["formatBlock", "h3"],
  "##": () => ["formatBlock", "h4"],
  ">": () => ["formatBlock", "blockquote"],
};

/**
 * A space just typed after one of the shortcuts at the start of a line: the line becomes a list, a heading or a quote and the marks
 * (and the space) go. Answers whether it did.
 */
export function lineShortcut(root: HTMLElement): boolean {
  const range = rangeIn(root);
  if (!range || !range.collapsed) return false;
  const doc = root.ownerDocument;
  // From the start of the line (its block, or the box) to the caret.
  let block: Node = range.startContainer;
  while (block.parentNode && block.parentNode !== root && !(block instanceof HTMLElement && /^(P|DIV|LI|H[1-6]|BLOCKQUOTE)$/.test(block.tagName))) block = block.parentNode;
  const start = doc.createRange();
  start.setStart(block, 0);
  start.setEnd(range.startContainer, range.startOffset);
  const typed = start.toString().replace(/\u00A0/g, " ");
  if (!typed.endsWith(" ")) return false;
  const shortcut = SHORTCUTS[typed.slice(0, -1)];
  if (!shortcut || above(range.startContainer, "LI", root) || above(range.startContainer, "PRE", root)) return false;
  const picked = doc.getSelection();
  picked?.removeAllRanges();
  picked?.addRange(start);
  doc.execCommand("delete", false);
  const [command, value] = shortcut();
  doc.execCommand(command, false, value);
  return true;
}
