// The lines of a Markdown block, each taken apart into what leads it (quote
// marks, indent, list marker, checkbox) and its text. Lines of a code block are
// text from the block's own indent on, whatever they look like.

export interface Line {
  raw: string;
  /** `> ` marks, as written. */
  quote: string;
  indent: string;
  /** `-`, `*`, `+`, `1.` or `1)`; "" for none. */
  marker: string;
  gap: string;
  /** `[ ]` or `[x]`; "" for none. */
  box: string;
  boxGap: string;
  text: string;
}

export interface Lines {
  /** The lines with something on them. */
  lines: Line[];
  /** The empty lines (or lines of nothing but quote marks) before the `n`th line. */
  blanksBefore(n: number): string[];
  /** Where the `n`th line starts in the source. */
  offset(n: number): number;
  /** Everything from the `a`th line up to the end of the one before the `b`th, as written. */
  between(a: number, b: number): string[];
}

const LINE = /^((?:[ \t]{0,3}>[ \t]?)*)([ \t]*)(?:([-*+]|\d{1,9}[.)])([ \t]+|$))?(?:(\[[ xX]\])([ \t]+|$))?(.*)$/;
const FENCE = /^(`{3,}|~{3,})/;

/** The kind of a marker: "-" for a bullet, "1" for a number, "" for none. */
export const markerKind = (marker: string): string => (marker === "" ? "" : /\d/.test(marker) ? "1" : "-");

function take(raw: string): Line {
  const m = LINE.exec(raw)!;
  // A box is one only in an item.
  const boxed = m[3] !== undefined && m[5] !== undefined;
  return { raw, quote: m[1]!, indent: m[2]!, marker: m[3] ?? "", gap: m[4] ?? "", box: boxed ? m[5]! : "", boxGap: boxed ? (m[6] ?? "") : "", text: boxed ? m[7]! : (m[5] ?? "") + (m[6] ?? "") + m[7]! };
}

/** A line in a code block that opened with `fence`. */
function code(raw: string, fence: Line): Line {
  const quote = fence.quote !== "" ? (/^(?:[ \t]{0,3}>[ \t]?)*/.exec(raw)?.[0] ?? "") : "";
  const depth = fence.indent.length + fence.marker.length + fence.gap.length;
  const rest = raw.slice(quote.length);
  const indent = /^[ \t]*/.exec(rest)![0].slice(0, depth);
  return { raw, quote, indent, marker: "", gap: "", box: "", boxGap: "", text: rest.slice(indent.length) };
}

/** Where each item of a list starts in its source, those in its items left out. */
export function itemStarts(source: string): number[] {
  const width = (text: string) => text.replace(/\t/g, "    ").length;
  const starts: number[] = [];
  let words = 0;
  const { lines, offset } = linesOf(source);
  lines.forEach((line, n) => {
    if (line.marker === "" || line.quote !== "" || (starts.length > 0 && width(line.indent) >= words)) return;
    starts.push(offset(n));
    words = width(line.indent) + line.marker.length + Math.max(1, width(line.gap) > 4 ? 1 : width(line.gap));
  });
  return starts;
}

/** A table's row without the padding that lines its columns up, which changes with every word in the table. */
function unpadded(line: Line): Line {
  if (!/^\|.*\|$/.test(line.text)) return line;
  const cells = line.text.slice(1, -1).split(/(?<!\\)\|/).map((cell) => cell.trim().replace(/^(:?)-+(:?)$/, "$1---$2"));
  const text = `| ${cells.join(" | ")} |`;
  return { ...line, text, raw: line.raw.slice(0, line.raw.length - line.text.length) + text };
}

/** `written`: by the editor, whose tables are padded. */
export function linesOf(source: string, written = false): Lines {
  const all = source.split("\n");
  const lines: Line[] = [];
  /** Where each line stands among all lines. */
  const rows: number[] = [];
  let fence: { line: Line; mark: string } | null = null;
  all.forEach((raw, row) => {
    const line: Line = fence ? code(raw, fence.line) : written ? unpadded(take(raw)) : take(raw);
    if (line.marker === "" && line.text.trim() === "") return;
    lines.push(line);
    rows.push(row);
    const mark = FENCE.exec(line.text)?.[1];
    if (!fence && mark) fence = { line, mark };
    else if (fence && mark && mark[0] === fence.mark[0] && mark.length >= fence.mark.length && line.text.trim() === mark) fence = null;
  });
  const offsets = () => {
    let at = 0;
    return all.map((raw) => (at += raw.length + 1) - raw.length - 1);
  };
  let known: number[] | null = null;
  return {
    lines,
    offset: (n) => (known ??= offsets())[rows[n]!]!,
    blanksBefore: (n) => all.slice(n === 0 ? 0 : rows[n - 1]! + 1, rows[n]!),
    between: (a, b) => all.slice(rows[a]!, rows[b - 1]! + 1),
  };
}
