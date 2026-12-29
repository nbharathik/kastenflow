// Where a long Markdown text can be cut, so that its parts, read one after
// the other, give the blocks that the whole text gives. The best places are
// before a block that nothing above it can still be part of. In a list that
// goes on and on it is before one of its items (the next part's list then goes
// on with the last one's), and in a run of lines with nothing between them, a
// log, before a line.

/** What a cut falls before: a block of its own, the next item of a list, or a line of the same paragraph. */
export type CutKind = "block" | "item" | "line";

/** A cut before the character at `at`; the kind is what the text after it starts with. */
export interface Cut {
  at: number;
  kind: CutKind;
}

const FENCE = /^\s*(`{3,}|~{3,})(.*)$/;
const MATH = /^ {0,3}\$\$[^$]*$/;
const MATH_END = /^ {0,3}\$\$\s*$/;
const ITEM = /^(?:([-*+])|\d{1,9}([.)]))(?=[ \t]|$)/;
const TABLE_RULE = /^[ \t|:-]*-[ \t|:-]*\|[ \t|:-]*$|^[ \t|:-]*\|[ \t|:-]*-[ \t|:-]*$/;
const UNDERLINE = /^(?:=+|-+)\s*$/;
/** HTML that runs on over empty lines until its own end. */
const RAW: readonly [RegExp, RegExp][] = [
  [/^ {0,3}<!--/, /-->/],
  [/^ {0,3}<(?:pre|script|style|textarea)\b/i, /<\/(?:pre|script|style|textarea)>/i],
];
/** Blocks of the app that are kept as several pieces of HTML with ordinary blocks between: toggles, columns and views of pages. */
const OPENS = /^\s*(?:<details[\s>]|<!--\s*columns\b|<!--\s*view\s+(?:list|table|gallery|kanban|board)\b)/i;
const CLOSES = /(?:<\/details>|<!--\s*\/(?:columns|view)\s*-->)\s*$/i;

/** Every place `text` (its lines ended by `\n`) can be cut at, in order. */
export function cutsOf(text: string): Cut[] {
  const cuts: Cut[] = [];
  /** What ends the code, formula or HTML these lines are in. */
  let until: ((line: string) => boolean) | null = null;
  /** The marker of the list these lines are in. */
  let list: string | null = null;
  /** Toggles and columns open here, and how many of them the text still closes. */
  let depth = 0;
  let closers = text.match(new RegExp(CLOSES, "gim"))?.length ?? 0;
  /** Whether a run of lines can be cut before this one: not in a table, a quote or a piece of HTML. */
  let plain = false;
  let empty = true;
  for (let at = 0, end: number; at < text.length; at = end) {
    const stop = text.indexOf("\n", at);
    end = stop < 0 ? text.length : stop + 1;
    const line = text.slice(at, stop < 0 ? end : stop);
    if (until) {
      if (until(line)) until = null;
      empty = false;
      continue;
    }
    if (line.trim() === "") {
      empty = true;
      continue;
    }
    const indented = line[0] === " " || line[0] === "\t";
    const marked = indented ? null : ITEM.exec(line);
    // A number other than 1 in the middle of a paragraph does not begin a list.
    const begins: boolean = marked !== null && (empty || list !== null || marked[1] !== undefined || line.startsWith("1"));
    const marker: string | null = begins ? (marked![1] ?? marked![2]!) : null;
    const inList = list !== null && (indented || marker === list || (marker === null && !empty));
    if (depth === 0) {
      if (inList) {
        if (marker !== null) cuts.push({ at, kind: "item" });
      } else if (empty && !indented) cuts.push({ at, kind: "block" });
      else if (plain && !indented && marker === null && !UNDERLINE.test(line)) cuts.push({ at, kind: "line" });
    }
    if (!inList) {
      list = marker;
      plain = marker === null && (empty || plain) && !/^\s*[>|<]/.test(line);
    }
    if (TABLE_RULE.test(line)) plain = false;
    empty = false;
    if (OPENS.test(line) && !CLOSES.test(line)) {
      if (depth < closers) depth++;
    } else if (CLOSES.test(line)) {
      closers--;
      depth = Math.max(0, depth - 1);
    } else until = endOf(line);
  }
  return cuts;
}

/** What ends the code, formula or HTML that `line` opens, when it opens one that goes on after it. */
function endOf(line: string): ((line: string) => boolean) | null {
  const fence = FENCE.exec(line);
  if (fence && !(fence[1]![0] === "`" && fence[2]!.includes("`"))) {
    const [mark, length] = [fence[1]![0]!, fence[1]!.length];
    return (next) => {
      const close = FENCE.exec(next);
      return close !== null && close[1]![0] === mark && close[1]!.length >= length && close[2]!.trim() === "";
    };
  }
  if (MATH.test(line)) return (next) => MATH_END.test(next);
  for (const [open, close] of RAW) if (open.test(line) && !close.test(line)) return (next) => close.test(next);
  return null;
}

/** The definitions of a text (`[name]: address`, `[^1]: note`) by name, each its first line. */
export function definitionsOf(text: string): Map<string, string> {
  const found = new Map<string, string>();
  for (const [line, name] of text.matchAll(/^ {0,3}\[([^\]\n]+)\]:[ \t]*\S.*$/gm)) if (!found.has(nameOf(name!))) found.set(nameOf(name!), line);
  return found;
}

/** Those of `definitions` that `part` names. */
export function named(part: string, definitions: ReadonlyMap<string, string>): string {
  if (definitions.size === 0) return "";
  const used = new Set<string>();
  for (const [, name] of part.matchAll(/\[([^[\]\n]+)\]/g)) {
    const line = definitions.get(nameOf(name!));
    if (line) used.add(line);
  }
  return [...used].join("\n\n");
}

/** Names are the same whatever their case and spacing, as Markdown has it. */
const nameOf = (name: string) => name.trim().replace(/\s+/g, " ").toLowerCase();
