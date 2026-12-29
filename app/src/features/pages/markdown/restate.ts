// A changed block said in the bytes it had. An editor writes a whole list for
// one letter typed in it, in its own spelling: `*` becomes `-`, four spaces
// become two, a bare address gets brackets. This takes what the editor wrote for
// the block before and after the change, and makes the same change to the source:
// a line that did not change keeps its bytes, a line that did changes only where
// it did, and a new line is spelled like the lines around it. The result is a
// proposal: the caller reads it back and keeps it only if it says the same.

import { alignSequences } from "./align";
import { linesOf, markerKind, type Line, type Lines } from "./lines";

/** Where typed text goes when the source has marks of its own at that place: before them, after them, or not
 * asked: the changed line is then the editor's. */
export type Way = "before" | "after" | "fresh";
export const WAYS: readonly Way[] = ["before", "after", "fresh"];

/** Lines the editor wrote for lines of the source: nearly always one for one. */
interface Group {
  /** Index ranges, the end left out: in what the editor wrote, and in the source. */
  written: [number, number];
  source: [number, number];
}

/** `source` with the change that leads from `before` to `after` made to it. */
export function restate(source: string, before: string, after: string, way: Way): string {
  const src = linesOf(source);
  const was = linesOf(before, true);
  const now = linesOf(after, true);
  const groups = groupLines(src.lines, was.lines);
  const groupOf = new Map<number, number>();
  groups.forEach((g, i) => {
    for (let w = g.written[0]; w < g.written[1]; w++) groupOf.set(w, i);
  });
  const from = pairLines(was.lines, now.lines);
  const spelling = new Spelling(src, was, groups);

  const out: string[] = [];
  /** The group the last line written came from, or null for a new line. */
  let last: number | null = null;
  let started = false;
  for (let n = 0; n < now.lines.length; n++) {
    const line = now.lines[n]!;
    const first = n;
    const g = from[n]! >= 0 ? groupOf.get(from[n]!)! : null;
    const group = g === null ? null : groups[g]!;
    // The whole group must still be there, in one piece.
    const size = group ? group.written[1] - group.written[0] : 1;
    const whole = group !== null && from[n] === group.written[0] && Array.from({ length: size }, (_, i) => from[n + i] === group.written[0] + i).every(Boolean);

    let text: string[];
    if (group && whole) {
      const same = Array.from({ length: size }, (_, i) => was.lines[group.written[0] + i]!.raw === now.lines[n + i]!.raw).every(Boolean);
      const lines = src.lines.slice(group.source[0], group.source[1]);
      if (same) text = lines.length === 0 ? [] : src.between(group.source[0], group.source[1]);
      else if (size === 1 && lines.length === 1) text = [spelling.edited(lines[0]!, was.lines[group.written[0]]!, line, way)];
      else if (lines.length === 0) text = now.between(n, n + size);
      else text = editText(src.between(group.source[0], group.source[1]).join("\n"), was.between(...group.written).join("\n"), now.between(n, n + size).join("\n"), way).split("\n");
      n += size - 1;
    } else text = [spelling.fresh(line)];
    const listed = spelling.inList;
    spelling.saw(line, text[0]);

    if (text.length > 0) {
      if (started) out.push(...blanks(first, g, last, listed));
      out.push(...text);
      started = true;
      last = group && whole ? g : null;
    }
  }
  return out.join("\n");

  /** The empty lines before the `n`th line now: the source's own between lines that stood together there. */
  function blanks(n: number, g: number | null, prev: number | null, listed: boolean): string[] {
    const wanted = now.blanksBefore(n);
    const stood = g !== null && was.lines[groups[g]!.written[0]]!.quote === now.lines[n]!.quote;
    if (g !== null && prev !== null && stood && g > prev && groups.slice(prev + 1, g).every((x) => x.source[0] === x.source[1])) {
      const own = src.blanksBefore(groups[g]!.source[0]);
      if (g > prev + 1) return own;
      const more = wanted.length - was.blanksBefore(groups[g]!.written[0]).length;
      return more >= 0 ? [...own, ...wanted.slice(wanted.length - more)] : own.slice(0, Math.max(0, own.length + more));
    }
    const line = now.lines[n]!;
    // An empty item after a line of text needs its empty line, or it is read as part of that text.
    if (!listed || line.marker === "" || line.box + line.text === "" || spelling.apart === null) return wanted;
    if (!spelling.apart) return [];
    return wanted.length > 0 ? wanted : [line.quote.trimEnd()];
  }
}

const keyOf = (line: Line) => line.text.replace(/[^\p{L}\p{N}]+/gu, "");

/** Which lines of the source stand for which lines the editor wrote. */
function groupLines(source: readonly Line[], written: readonly Line[]): Group[] {
  const groups: Group[] = [];
  const add = (w: [number, number], s: [number, number]) => {
    const [wn, sn] = [w[1] - w[0], s[1] - s[0]];
    if (wn === sn) for (let i = 0; i < wn; i++) groups.push({ written: [w[0] + i, w[0] + i + 1], source: [s[0] + i, s[0] + i + 1] });
    // Lines only the source has (the underline of a heading) belong to the line before them.
    else if (wn === 0 && groups.length > 0) groups[groups.length - 1]!.source[1] = s[1];
    else if (wn > 0) groups.push({ written: w, source: s });
  };
  if (source.length === written.length) {
    add([0, written.length], [0, source.length]);
    return groups;
  }
  const [keys, own] = [written.map(keyOf), source.map(keyOf)];
  const match = alignSequences(keys, own, (a, b) => a !== "" && a === b);
  let [w, s] = [0, 0];
  match.forEach((at, i) => {
    if (at < 0) return;
    add([w, i], [s, at]);
    add([i, i + 1], [at, at + 1]);
    [w, s] = [i + 1, at + 1];
  });
  add([w, written.length], [s, source.length]);
  return groups;
}

function similar(a: Line, b: Line): boolean {
  if (a.text === b.text) return true;
  const short = Math.min(a.text.length, b.text.length);
  let start = 0;
  while (start < short && a.text[start] === b.text[start]) start++;
  let end = 0;
  while (end < short - start && a.text[a.text.length - 1 - end] === b.text[b.text.length - 1 - end]) end++;
  return start + end > 0 && start + end >= short / 2;
}

/** For each line now, the line it was, or -1 for a new one. */
function pairLines(was: readonly Line[], now: readonly Line[]): number[] {
  const from = new Array<number>(now.length).fill(-1);
  const pair = (w: [number, number], n: [number, number], eq: (a: Line, b: Line) => boolean, inner: (w: [number, number], n: [number, number]) => void) => {
    const match = alignSequences(was.slice(...w), now.slice(...n), eq);
    let [pw, pn] = [w[0], n[0]];
    match.forEach((at, i) => {
      if (at < 0) return;
      from[n[0] + at] = w[0] + i;
      inner([pw, w[0] + i], [pn, n[0] + at]);
      [pw, pn] = [w[0] + i + 1, n[0] + at + 1];
    });
    inner([pw, w[1]], [pn, n[1]]);
  };
  pair([0, was.length], [0, now.length], (a, b) => a.raw === b.raw, (w, n) => {
    if (w[0] === w[1] || n[0] === n[1]) return;
    pair(w, n, similar, (w2, n2) => {
      if (w2[1] - w2[0] !== n2[1] - n2[0]) return;
      for (let i = 0; i < w2[1] - w2[0]; i++) from[n2[0] + i] = w2[0] + i;
    });
  });
  return from;
}

/** An item that is open while lines are written: where its words start in the editor's spelling, and how the
 * source spells it and what is in it. */
interface Open {
  quote: string;
  at: number;
  indent: string;
  width: number;
  kind: string;
  child: { indent: string; marker: string; gap: string } | null;
}

/** How the source spells its lists, for lines it does not have yet. */
class Spelling {
  private open: Open[] = [];
  private top: Open["child"] = null;
  /** How far an item in an item is set in, by the marker of the outer one. */
  private readonly inset = new Map<string, string>();
  private readonly markers = new Map<string, string>();
  /** False for a list that numbers every item 1. */
  private counts = true;
  /** Whether the source's items stand apart; null when it does not say. */
  readonly apart: boolean | null = null;

  constructor(src: Lines, was: Lines, groups: readonly Group[]) {
    let [close, wide] = [0, 0];
    for (const g of groups) {
      if (g.source[1] - g.source[0] !== 1 || g.written[1] - g.written[0] !== 1) continue;
      const line = src.lines[g.source[0]]!;
      if (line.marker === "") continue;
      const parent = this.parentOf(was.lines[g.written[0]]!);
      if (parent && line.indent.startsWith(parent.indent) && !this.inset.has(parent.kind)) this.inset.set(parent.kind, line.indent.slice(parent.indent.length));
      if (markerKind(line.marker) === "1" && parseInt(line.marker) !== parseInt(was.lines[g.written[0]]!.marker)) this.counts = false;
      if (!this.markers.has(markerKind(line.marker))) this.markers.set(markerKind(line.marker), line.marker);
      this.saw(was.lines[g.written[0]]!, line.raw);
      if (g.source[0] === 0) continue;
      if (src.blanksBefore(g.source[0]).length > 0) wide++;
      else close++;
    }
    if (close + wide > 0) this.apart = wide > close;
    this.open = [];
    this.top = null;
  }

  /** The open item that a line the editor set in this far is in. */
  private parentOf(line: Line): Open | null {
    const width = line.indent.length;
    return this.open.filter((o) => o.quote === line.quote && o.at <= width).at(-1) ?? null;
  }

  /** Whether the line before the next one is in a list. */
  get inList(): boolean {
    return this.open.length > 0;
  }

  /** Remembers how `line` came out, for the lines after it. */
  saw(line: Line, text: string | undefined): void {
    if (line.marker === "" || text === undefined) {
      this.open = this.open.filter((o) => o.quote === line.quote && o.at <= line.indent.length);
      return;
    }
    const [out] = linesOf(text).lines;
    if (!out || out.marker === "") return;
    const parent = this.parentOf(line);
    const child = { indent: out.indent, marker: out.marker, gap: out.gap || " " };
    if (parent) parent.child = child;
    else this.top = child;
    this.open = this.open.filter((o) => o.quote === line.quote && o.at <= line.indent.length);
    this.open.push({
      quote: line.quote,
      at: line.indent.length + line.marker.length + Math.max(1, line.gap.length),
      indent: out.indent,
      width: out.marker.length + Math.max(1, out.gap.length),
      kind: markerKind(line.marker),
      child: null,
    });
  }

  private indentIn(parent: Open | null): string {
    if (!parent) return "";
    return parent.indent + (this.inset.get(parent.kind) ?? " ".repeat(parent.width));
  }

  /** Quote marks, indent and marker for a line at a place the source has no line for. */
  private lead(line: Line): string {
    const parent = this.parentOf(line);
    const beside = parent ? parent.child : this.top;
    const extra = parent ? line.indent.length - parent.at : line.indent.length;
    if (line.marker === "") return line.quote + this.indentIn(parent) + " ".repeat(Math.max(0, extra));
    const kind = markerKind(line.marker);
    const like = beside && markerKind(beside.marker) === kind ? beside.marker : (this.markers.get(kind) ?? line.marker);
    return line.quote + (beside?.indent ?? this.indentIn(parent)) + (kind === "1" && this.counts ? numbered(line.marker, like) : like) + (line.gap === "" ? "" : (beside?.gap ?? line.gap));
  }

  fresh(line: Line): string {
    return this.lead(line) + line.box + line.boxGap + line.text;
  }

  /** `src`, a line of the source the editor wrote as `was`, now that it writes `now`. */
  edited(src: Line, was: Line, now: Line, way: Way): string {
    const inPlace = was.quote === now.quote && was.indent === now.indent && markerKind(was.marker) === markerKind(now.marker) && (src.marker === "") === (now.marker === "");
    let lead: string;
    if (inPlace) {
      const marker = was.marker !== now.marker && markerKind(now.marker) === "1" && this.counts ? numbered(now.marker, src.marker) : src.marker;
      const empty = now.text === "" && now.box === "";
      lead = src.quote + src.indent + marker + (empty ? "" : src.gap || now.gap);
    } else lead = this.lead(now);
    const box = was.box === now.box && src.box !== "" ? src.box : now.box;
    const own = /^<br\s*\/?>$/i.test(src.text.trim()) ? "" : src.text;
    return lead + box + (box === "" || now.text === "" ? "" : src.boxGap || now.boxGap) + (was.text === now.text ? own : way === "fresh" ? now.text : editText(own, was.text, now.text, way));
  }
}

/** The number of one marker in the style (`.` or `)`) of another. */
const numbered = (marker: string, like: string) => `${parseInt(marker)}${like.at(-1) === ")" ? ")" : "."}`;

/** The most characters of a line compared one by one with the source's. */
const MAX_CHARS = 2000;

/** The change from `was` to `now` made to `own`, another spelling of `was`. */
export function editText(own: string, was: string, now: string, way: Way): string {
  if (own === was || way === "fresh") return now;
  if (was === now) return own;
  if (own.length > MAX_CHARS || was.length > MAX_CHARS) return now;
  const words = (text: string) => text.match(/[\p{L}\p{N}]+|\s|[^\p{L}\p{N}\s]/gu) ?? [];
  const [a, b] = [words(was), words(now)];
  const same = alignSequences(a, b, (x, y) => x === y);
  const at = alignSequences([...split(was)], [...split(own)], (x, y) => x === y);
  /** Where the character of `was` at `i`, or the nearest one on that side, is in `own`. */
  const left = (i: number) => {
    for (let k = i - 1; k >= 0; k--) if (at[k]! >= 0) return at[k]! + 1;
    return 0;
  };
  const right = (i: number) => {
    for (let k = i; k < at.length; k++) if (at[k]! >= 0) return at[k]!;
    return own.length;
  };
  let out = "";
  let done = 0;
  const change = (from: number, to: number, text: string) => {
    if (from === to && text === "") return;
    // Marks only the source has beside the changed words stay.
    const inside = at.slice(from, to).filter((k) => k >= 0);
    let [start, end] = [inside[0] ?? left(from), (inside.at(-1) ?? right(to) - 1) + 1];
    if (from === to) start = end = way === "before" ? start : end;
    out += own.slice(done, Math.max(done, start)) + text;
    done = Math.max(done, end);
  };
  let [i, j, pos] = [0, 0, 0];
  for (let k = 0; k <= a.length; k++) {
    const to = k < a.length ? same[k]! : b.length;
    if (to < 0) continue;
    const gone = a.slice(i, k).join("").length;
    change(pos, pos + gone, b.slice(j, to).join(""));
    pos += gone + (a[k]?.length ?? 0);
    [i, j] = [k + 1, to + 1];
  }
  return out + own.slice(done);
}

/** The text by UTF-16 unit, so that places in it are places in the string. */
const split = (text: string) => text.split("");
