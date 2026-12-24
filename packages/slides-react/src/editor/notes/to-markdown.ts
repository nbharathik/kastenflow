// The speaker notes are kept as Markdown, but written like a page: bold is bold, a list is a list, and no `**` or `- ` shows. This
// reads what the box shows (the elements the notes were drawn as, and what the browser made of the typing) back into the Markdown
// the deck keeps, the little that `present/notes.tsx` draws: paragraphs, headings, lists, quotes, code, and bold, italic, struck,
// highlighted, code and links inside a line.

/** The marks a style of words is written with. */
const MARKS: Record<string, string> = { STRONG: "**", B: "**", EM: "*", I: "*", S: "~~", STRIKE: "~~", DEL: "~~", MARK: "==", CODE: "`" };

const BLOCKS = new Set(["P", "DIV", "H1", "H2", "H3", "H4", "H5", "H6", "UL", "OL", "LI", "BLOCKQUOTE", "PRE", "HR"]);

const isBlock = (node: Node): boolean => node instanceof HTMLElement && BLOCKS.has(node.tagName);

/** The marks a span the browser styled (rather than tagged) stands for. */
function spanMarks(span: HTMLElement): string[] {
  const style = span.style;
  const marks: string[] = [];
  if (style.fontWeight === "bold" || Number(style.fontWeight) >= 600) marks.push("**");
  if (style.fontStyle === "italic") marks.push("*");
  if (style.textDecoration.includes("line-through") || style.textDecorationLine.includes("line-through")) marks.push("~~");
  return marks;
}

/** Puts marks round words, outside the spaces at their ends (`** bold**` is not bold in Markdown). */
function wrap(inner: string, mark: string): string {
  const core = inner.trim();
  if (core === "") return inner;
  const lead = inner.slice(0, inner.indexOf(core));
  const trail = inner.slice(lead.length + core.length);
  return `${lead}${mark}${core}${mark}${trail}`;
}

/** One node inside a line, as Markdown. */
function inlineNode(node: Node): string {
  // The zero-width space is the one a style typed as Markdown leaves after itself, so the caret can step out of it.
  if (node.nodeType === Node.TEXT_NODE) return (node.textContent ?? "").replaceAll("​", "").replaceAll(" ", " ");
  if (!(node instanceof HTMLElement)) return "";
  if (node.tagName === "BR") return "\n";
  // A block the browser left inside a line (a div after Enter): its own line.
  if (isBlock(node)) return `\n${inlineOf(node)}\n`;
  const inner = inlineOf(node);
  if (node.tagName === "A") {
    const href = node.getAttribute("href") ?? "";
    return href && inner.trim() ? `[${inner.trim()}](${href})` : inner;
  }
  if (node.tagName === "CODE") return inner.trim() ? `\`${inner}\`` : inner;
  const mark = MARKS[node.tagName];
  if (mark) return wrap(inner, mark);
  if (node.tagName === "SPAN") return spanMarks(node).reduce(wrap, inner);
  return inner;
}

function inlineOf(parent: Node): string {
  let out = "";
  for (const child of parent.childNodes) out += inlineNode(child);
  return out;
}

/** A line that stays one line (a heading, a list item). */
const oneLine = (text: string): string => text.replace(/\s*\n\s*/g, " ").trim();

/** The lines of a paragraph: the line breaks kept, the empty lines at its ends dropped. */
const paragraph = (text: string): string => text.replace(/^\n+|\n+$/g, "").replace(/\n{2,}/g, "\n").replace(/[ \t]+$/gm, "");

/** A list's items, one a line, the lists inside an item following it. */
function listOf(list: HTMLElement): string[] {
  const ordered = list.tagName === "OL";
  const rows: string[] = [];
  for (const item of list.children) {
    if (item.tagName === "UL" || item.tagName === "OL") {
      rows.push(...listOf(item as HTMLElement));
      continue;
    }
    const own = [...item.childNodes].filter((child) => !(child instanceof HTMLElement && (child.tagName === "UL" || child.tagName === "OL")));
    const words = oneLine(own.map(inlineNode).join(""));
    if (words) rows.push(`${ordered ? `${rows.length + 1}.` : "-"} ${words}`);
    for (const child of item.children) if (child.tagName === "UL" || child.tagName === "OL") rows.push(...listOf(child as HTMLElement));
  }
  return rows;
}

/** The lines of a code block: Enter makes a line break in it, which is no character of its text. */
function codeOf(pre: HTMLElement): string {
  const copy = pre.cloneNode(true) as HTMLElement;
  for (const br of copy.querySelectorAll("br")) br.replaceWith("\n");
  return copy.textContent ?? "";
}

/** A block, as Markdown; null for one that holds nothing. */
function blockOf(block: HTMLElement): string | null {
  const tag = block.tagName;
  if (tag === "HR") return "---";
  if (tag === "PRE") return `\`\`\`\n${codeOf(block).replace(/\n$/, "")}\n\`\`\``;
  if (tag === "UL" || tag === "OL") {
    const rows = listOf(block);
    return rows.length > 0 ? rows.join("\n") : null;
  }
  if (tag === "BLOCKQUOTE") {
    const inner = toMarkdown(block);
    return inner ? inner.split("\n").map((row) => (row ? `> ${row}` : ">")).join("\n") : null;
  }
  const heading = /^H([1-6])$/.exec(tag);
  if (heading) {
    const words = oneLine(inlineOf(block));
    // The notes draw `#` as the third level of heading (`present/notes.tsx`), so h3 is `#`, h4 `##`.
    return words ? `${"#".repeat(Math.max(Number(heading[1]) - 2, 1))} ${words}` : null;
  }
  // A paragraph, or a div that holds blocks of its own.
  if ([...block.childNodes].some(isBlock)) return toMarkdown(block) || null;
  const words = paragraph(inlineOf(block));
  return words.trim() ? words : null;
}

/** What `root` shows, as the Markdown the deck keeps: blocks apart by an empty line. */
export function toMarkdown(root: Node): string {
  const blocks: string[] = [];
  let loose = "";
  const flush = () => {
    const words = paragraph(loose);
    if (words.trim()) blocks.push(words);
    loose = "";
  };
  for (const child of root.childNodes) {
    if (isBlock(child)) {
      flush();
      const block = blockOf(child as HTMLElement);
      if (block !== null) blocks.push(block);
    } else loose += inlineNode(child);
  }
  flush();
  return blocks.join("\n\n");
}
