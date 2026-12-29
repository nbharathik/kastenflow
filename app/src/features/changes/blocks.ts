// A page's text cut into its blocks, by its lines alone: a paragraph, a
// heading, one item of a list with what is under it, a whole table, callout,
// toggle, piece of code or set of columns. No editor is needed, so it is quick
// and can be used anywhere. What it cannot tell only makes a block larger or
// smaller: the blocks and what stands between them are always the text itself.

export type BlockKind = "paragraph" | "heading" | "item" | "table" | "quote" | "code" | "html" | "columns" | "rule";

export interface TextBlock {
  kind: BlockKind;
  /** Where it stands in the text; what is between two blocks is white space. */
  start: number;
  end: number;
  src: string;
  /** What two blocks are compared by: its text, whatever its line ends and the number of its item. */
  key: string;
}

const BLANK = /^[ \t]*$/;
const FENCE = /^ {0,3}(`{3,}|~{3,})(.*)$/;
const HEADING = /^ {0,3}#{1,6}(?:[ \t]|$)/;
const RULE = /^ {0,3}(?:(?:\*[ \t]*){3,}|(?:-[ \t]*){3,}|(?:_[ \t]*){3,})$/;
const QUOTE = /^ {0,3}>/;
const ITEM = /^( {0,3})([-*+]|\d{1,9}[.)])([ \t]+|$)/;
const UNDERLINE = /^ {0,3}(?:=+|-+)[ \t]*$/;
const TABLE_RULE = /^ {0,3}\|?[ \t]*:?-+:?[ \t]*(?:\|[ \t]*:?-+:?[ \t]*)*\|?[ \t]*$/;
const COLUMNS = /^ {0,3}<!--\s*columns\b/;
const COLUMNS_END = /<!--\s*\/columns\s*-->/;
const HTML = /^ {0,3}<(?:[a-zA-Z/!?])/;

/** The width of the space at the start of a line; a tab goes to the next stop of four. */
function indentOf(line: string): number {
  let width = 0;
  for (const ch of line) {
    if (ch === " ") width++;
    else if (ch === "\t") width += 4 - (width % 4);
    else break;
  }
  return width;
}

/** The lines of a text without their ends, and where each starts. */
function linesIn(text: string): { lines: string[]; starts: number[] } {
  const lines: string[] = [];
  const starts: number[] = [];
  let at = 0;
  while (at < text.length) {
    const found = text.indexOf("\n", at);
    const end = found < 0 ? text.length : found;
    starts.push(at);
    lines.push(text.slice(at, end > at && text[end - 1] === "\r" ? end - 1 : end));
    at = end + 1;
  }
  return { lines, starts };
}

/** The line after a fenced block that opens on line `from`. */
function afterFence(lines: readonly string[], from: number, mark: string): number {
  const closes = new RegExp(`^ {0,3}${mark[0] === "~" ? "~" : "`"}{${mark.length},}[ \\t]*$`);
  for (let i = from + 1; i < lines.length; i++) if (closes.test(lines[i]!)) return i + 1;
  return lines.length;
}

/** The line after the one that closes what `opens` and `closes` count, or -1 when it never closes. */
function afterPair(lines: readonly string[], from: number, opens: RegExp, closes: RegExp): number {
  let depth = 0;
  for (let i = from; i < lines.length; i++) {
    const fence = i > from ? FENCE.exec(lines[i]!) : null;
    if (fence) {
      i = afterFence(lines, i, fence[1]!) - 1;
      continue;
    }
    depth += (lines[i]!.match(opens)?.length ?? 0) - (lines[i]!.match(closes)?.length ?? 0);
    if (depth <= 0) return i + 1;
  }
  return -1;
}

/** Whether a line starts a block of its own even right under a paragraph. */
function interrupts(line: string): boolean {
  if (HEADING.test(line) || QUOTE.test(line) || RULE.test(line) || COLUMNS.test(line) || /^ {0,3}<\/?(?:details|div|table|!--)/i.test(line)) return true;
  const fence = FENCE.exec(line);
  if (fence) return fence[1]![0] === "~" || !fence[2]!.includes("`");
  const item = ITEM.exec(line);
  return item !== null && item[3] !== "" && (/^[-*+]/.test(item[2]!) || /^1[.)]/.test(item[2]!));
}

const untilBlank = (lines: readonly string[], from: number) => {
  let i = from + 1;
  while (i < lines.length && !BLANK.test(lines[i]!)) i++;
  return i;
};

/** An item with everything under it: lines set in as far as its text, and the rest of its own paragraph. */
function afterItem(lines: readonly string[], from: number, item: RegExpExecArray): number {
  const inner = item[3] === "" ? item[1]!.length + item[2]!.length + 1 : item[1]!.length + item[2]!.length + Math.min(indentOf(item[3]!), 4);
  let last = from;
  let i = from + 1;
  while (i < lines.length) {
    const line = lines[i]!;
    if (BLANK.test(line)) {
      i++;
      continue;
    }
    const under = indentOf(line) >= inner;
    if (!under && (i - 1 !== last || interrupts(line) || ITEM.test(line))) break;
    const fence = under ? FENCE.exec(line.trimStart()) : null;
    if (fence) {
      // A fence inside the item: up to its end, or to a line that is no longer in the item.
      let j = i + 1;
      const closes = (text: string) => text.trim().startsWith(fence[1]!) && /^[`~]+$/.test(text.trim());
      while (j < lines.length && (BLANK.test(lines[j]!) || indentOf(lines[j]!) >= inner) && !closes(lines[j]!)) j++;
      if (j < lines.length && closes(lines[j]!) && indentOf(lines[j]!) >= inner) j++;
      last = j - 1;
      while (last > i && BLANK.test(lines[last]!)) last--;
      i = j;
      continue;
    }
    last = i++;
  }
  return last + 1;
}

/** The kind of the block that starts on line `at`, and the line after it. */
function blockAt(lines: readonly string[], at: number): [BlockKind, number] {
  const line = lines[at]!;
  const fence = FENCE.exec(line);
  if (fence && (fence[1]![0] === "~" || !fence[2]!.includes("`"))) return ["code", afterFence(lines, at, fence[1]!)];
  if (/^ {0,3}\$\$[ \t]*$/.test(line)) {
    const end = lines.findIndex((l, i) => i > at && /^ {0,3}\$\$[ \t]*$/.test(l));
    return end < 0 ? ["paragraph", untilBlank(lines, at)] : ["code", end + 1];
  }
  if (COLUMNS.test(line)) {
    const end = afterPair(lines, at, /<!--\s*columns\b/g, /<!--\s*\/columns\s*-->/g);
    if (end > 0 && COLUMNS_END.test(lines[end - 1]!)) return ["columns", end];
  }
  if (/^ {0,3}<details\b/i.test(line)) {
    const end = afterPair(lines, at, /<details\b/gi, /<\/details>/gi);
    if (end > 0) return ["html", end];
  }
  if (/^ {0,3}<!--/.test(line)) {
    const end = lines.findIndex((l, i) => i >= at && l.includes("-->"));
    if (end >= 0) return ["html", end + 1];
  }
  if (HEADING.test(line)) return ["heading", at + 1];
  if (RULE.test(line)) return ["rule", at + 1];
  if (QUOTE.test(line)) {
    let i = at + 1;
    while (i < lines.length && !BLANK.test(lines[i]!) && (QUOTE.test(lines[i]!) || !interrupts(lines[i]!))) i++;
    return ["quote", i];
  }
  const item = ITEM.exec(line);
  if (item) return ["item", afterItem(lines, at, item)];
  if (HTML.test(line)) return ["html", untilBlank(lines, at)];
  if (indentOf(line) >= 4) {
    let i = at + 1;
    let last = at;
    for (; i < lines.length; i++) {
      if (BLANK.test(lines[i]!)) continue;
      if (indentOf(lines[i]!) < 4) break;
      last = i;
    }
    return ["code", last + 1];
  }
  const under = lines[at + 1];
  if (under !== undefined && line.includes("|") && under.includes("-") && under.includes("|") && TABLE_RULE.test(under)) return ["table", untilBlank(lines, at)];
  for (let i = at + 1; i < lines.length; i++) {
    if (BLANK.test(lines[i]!)) return ["paragraph", i];
    if (UNDERLINE.test(lines[i]!)) return ["heading", i + 1];
    if (interrupts(lines[i]!)) return ["paragraph", i];
  }
  return ["paragraph", lines.length];
}

function keyOf(kind: BlockKind, src: string): string {
  const text = src.includes("\r") ? src.replace(/\r\n/g, "\n") : src;
  // An item put in above gives every numbered item under it a new number: they are the same items.
  return kind === "item" ? text.replace(/^( {0,3})\d{1,9}(?=[.)])/, (_, space: string) => `${space}1`) : text;
}

/** The blocks of a page's text, in order. */
export function blocksOf(text: string): TextBlock[] {
  const { lines, starts } = linesIn(text);
  const blocks: TextBlock[] = [];
  let at = 0;
  while (at < lines.length) {
    if (BLANK.test(lines[at]!)) {
      at++;
      continue;
    }
    const [kind, next] = blockAt(lines, at);
    const start = starts[at]!;
    const end = starts[next - 1]! + lines[next - 1]!.length;
    const src = text.slice(start, end);
    blocks.push({ kind, start, end, src, key: keyOf(kind, src) });
    at = next;
  }
  return blocks;
}
