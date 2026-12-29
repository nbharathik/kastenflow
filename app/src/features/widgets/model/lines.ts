// The lines of a widget as a tree that knows where each value stands, for
// `read` (what is drawn) and `change` (which touches only a value's own bytes).

export interface Line {
  /** Where the line begins and where its text ends, without the line end. */
  start: number;
  end: number;
  /** Where the next line begins. */
  next: number;
}

/** A setting's line, and where in the source its value stands. */
export interface Own {
  key: string;
  value: string;
  line: number;
  from: number;
  to: number;
}

export interface Node {
  kind: string;
  title: string;
  /** Where the kind ends, and where the title stands. */
  kindEnd: number;
  from: number;
  to: number;
  line: number;
  /** The last line that belongs to it or to a part inside it. */
  last: number;
  /** The column of its `- `, which everything of its own is further in than; -1 for the first part. */
  dash: number;
  /** The spaces before its line. */
  lead: string;
  own: Own[];
  parts: Node[];
  up: Node | null;
}

export interface Scan {
  lines: Line[];
  root: Node | null;
  /** Lines that are neither a part, a setting, empty nor a remark. */
  odd: number[];
}

export function linesOf(source: string): Line[] {
  const lines: Line[] = [];
  let start = 0;
  while (start < source.length) {
    let next = source.indexOf("\n", start);
    let end = next;
    if (next < 0) end = next = source.length;
    else next += 1;
    if (end > start && source[end - 1] === "\r") end -= 1;
    lines.push({ start, end, next });
    start = next;
  }
  return lines;
}

/** How far in a line begins; a tab counts as two columns, as one step in. */
function widthOf(line: string): number {
  let width = 0;
  for (const char of line) {
    if (char !== " " && char !== "\t") break;
    width += char === "\t" ? 2 : 1;
  }
  return width;
}

/** Splits `key: value` between `at` and `end`; without a colon the whole is the key. */
function pair(source: string, at: number, end: number): { key: string; keyEnd: number; value: string; from: number; to: number; colon: boolean } {
  const text = source.slice(at, end);
  const colon = text.indexOf(":");
  const head = (colon < 0 ? text : text.slice(0, colon)).trimEnd();
  if (colon < 0) return { key: head.toLowerCase(), keyEnd: at + head.length, value: "", from: at + head.length, to: at + head.length, colon: false };
  const rest = text.slice(colon + 1);
  const value = rest.trim();
  // An empty value is all the space after the colon.
  const from = value === "" ? at + colon + 1 : at + colon + 1 + rest.indexOf(value);
  return { key: head.toLowerCase(), keyEnd: at + head.length, value, from, to: value === "" ? end : from + value.length, colon: true };
}

export function scan(source: string): Scan {
  const lines = linesOf(source);
  const odd: number[] = [];
  let root: Node | null = null;
  let open: Node | null = null;
  for (const [index, line] of lines.entries()) {
    const text = source.slice(line.start, line.end);
    const body = text.trimStart();
    if (body.trim() === "" || body.startsWith("#")) continue;
    const lead = text.length - body.length;
    const indent = widthOf(text);
    const dash = root && /^-(?:[ \t]+|$)/.exec(body);
    const at = line.start + lead + (dash?.[0].length ?? 0);
    const found = pair(source, at, line.end);
    if (!root) {
      root = nodeOf(found, index, -1, text.slice(0, lead), null);
      open = root;
      continue;
    }
    while (open!.up && open!.dash >= indent) open = open!.up;
    if (dash) {
      const part: Node = nodeOf(found, index, indent, text.slice(0, lead), open);
      open!.parts.push(part);
      open = part;
    } else if (!found.colon || found.key === "") {
      odd.push(index);
    } else {
      open!.own.push({ key: found.key, value: found.value, line: index, from: found.from, to: found.to });
    }
    for (let part: Node | null = open; part; part = part.up) part.last = index;
  }
  return { lines, root, odd };
}

function nodeOf(found: ReturnType<typeof pair>, line: number, dash: number, lead: string, up: Node | null): Node {
  return { kind: found.key, title: found.value, kindEnd: found.keyEnd, from: found.from, to: found.to, line, last: line, dash, lead, own: [], parts: [], up };
}

export function nodeAt(root: Node | null, path: readonly number[]): Node | null {
  let node = root;
  for (const index of path) node = node?.parts[index] ?? null;
  return node;
}
