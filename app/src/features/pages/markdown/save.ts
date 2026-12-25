// Writing a note back: copy every block the user did not change, re-serialize
// the rest, then check that the result reopens with the structure the editor
// holds.

import { alignSequences } from "./align";
import { contextualParser, isBlank, type MarkdownCodec, type Snapshot, type Unit } from "./codec";
import { SaveMemory } from "./memory";

/** A stretch of the saved text: a block copied from the source, or current
 * nodes written by the editor's serializer. `from`/`to` index `current`. */
type Segment<N> =
  | { kind: "verbatim"; unit: Unit<N>; from: number; to: number }
  | { kind: "fresh"; gap: string | null; from: number; to: number; was?: Unit<N> };

/** Where each source block stood, by its number in the source. Blocks that now
 * stand next to ones they never stood beside (moved, or with a block taken from
 * between them) are told by it. */
type Order<N> = ReadonlyMap<Unit<N>, number>;

type Fresh<N> = Extract<Segment<N>, { kind: "fresh" }>;
/** The text of a piece written afresh; "" when there is nothing to write. */
interface Written {
  text: string;
  /** Read back already, and found to say what the page says. */
  checked: boolean;
}
/** Writes a piece, once for all passes. */
type Write<N> = (segment: Fresh<N>) => Written;

/** The most blocks-by-nodes comparisons made to find blocks that moved. Past
 * it they are written afresh, as any edited block is. */
const MAX_MOVE_WORK = 1_000_000;

/** Re-serialized blocks can fuse with a neighbour (two lists with the same
 * marker become one list), so broken regions are re-serialized together with
 * their neighbours until the text reopens as the editor holds it. Each pass
 * merges segments, so this terminates; the cap only bounds pathological notes. */
const MAX_WIDENING_PASSES = 64;

/** Writes `current` back, copying every unchanged block from the source. `memory` is that of the note's saves, when there are more. */
export function saveMarkdown<N>(codec: MarkdownCodec<N>, snapshot: Snapshot<N>, current: readonly N[], memory = new SaveMemory<N>()): string {
  const parse = memory.reading(snapshot.context, contextualParser(codec, snapshot.context));
  const planned = plan(codec, snapshot, current);
  const order = numbered(snapshot.units);
  // With blocks moved, a block's own gap is right only after the block it followed.
  const gaps = planned.moved ? order : null;
  let segments = planned.segments.flatMap((seg) => (seg.kind === "fresh" ? longApart(codec, seg, current) : [seg]));
  const written = new Map<Segment<N>, Written>();
  const write = (seg: Fresh<N>) => {
    let piece = written.get(seg);
    if (!piece) written.set(seg, (piece = memory.writing(seg.was?.src, current.slice(seg.from, seg.to), () => writeFresh(codec, seg, current, snapshot.eol, parse))));
    return piece;
  };
  for (let pass = 0; pass < MAX_WIDENING_PASSES; pass++) {
    const broken = brokenRegions(codec, snapshot, current, segments, parse, order, gaps, write);
    if (broken.length === 0) break;
    segments = widen(segments, broken);
  }
  return render(snapshot, segments, true, gaps, write);
}

/** `seg` with its long blocks as pieces of their own: what is typed beside one is then written without it. */
function longApart<N>(codec: MarkdownCodec<N>, seg: Fresh<N>, current: readonly N[]): Segment<N>[] {
  const nodes = current.slice(seg.from, seg.to);
  const old = seg.was?.nodes[0];
  // The source of an edited block goes with the block that is still of its kind.
  if (nodes.length < 2 || !nodes.some((node) => codec.long?.(node)) || (old && codec.typeOf(old) !== codec.typeOf(nodes[0]!))) return [seg];
  const pieces: Fresh<N>[] = [];
  nodes.forEach((node, i) => {
    const last = pieces.at(-1);
    if (last && !codec.long!(node) && !codec.long!(nodes[i - 1]!)) last.to++;
    else pieces.push(last ? { kind: "fresh", gap: null, from: seg.from + i, to: seg.from + i + 1 } : { ...seg, to: seg.from + 1 });
  });
  return pieces;
}

/** Each block's number in the source: one more than the block it was read after, two more when it did not stand beside the one
 * before it (a paste brought one of them). */
function numbered<N>(units: readonly Unit<N>[]): Order<N> {
  let at = 0;
  return new Map(units.map((u, ui) => [u, (at += ui > 0 && units[ui - 1]!.from !== u.from ? 2 : 1)]));
}

function plan<N>(codec: MarkdownCodec<N>, snapshot: Snapshot<N>, current: readonly N[]): { segments: Segment<N>[]; moved: boolean } {
  const { units } = snapshot;
  const match = alignSequences(
    units.flatMap((u) => u.nodes),
    current,
    codec.eq,
  );

  // A unit is intact when all its nodes survive, in order and adjacent.
  const placement = new Map<number, number>();
  let k = 0;
  units.forEach((u, ui) => {
    const idx = match.slice(k, k + u.nodes.length);
    k += u.nodes.length;
    const first = idx[0];
    if (first !== undefined && first >= 0 && idx.every((c, j) => c === first + j)) placement.set(ui, first);
  });

  // Blocks that are all still there but out of their old order were moved: they keep their source too.
  const moved = findMoves(units, placement, current, codec.eq);
  if (moved.size > 0) return { segments: planMoved(units, placement, moved, current), moved: true };

  const segments: Segment<N>[] = [];
  let cursor = 0;
  let hole: Unit<N>[] = [];
  const flush = (upTo: number) => {
    planHole(segments, hole, cursor, upTo);
    cursor = upTo;
    hole = [];
  };
  units.forEach((u, ui) => {
    const at = placement.get(ui);
    if (at === undefined) {
      hole.push(u);
      return;
    }
    flush(at);
    segments.push({ kind: "verbatim", unit: u, from: at, to: at + u.nodes.length });
    cursor = at + u.nodes.length;
  });
  flush(current.length);
  return { segments, moved: false };
}

/** Where blocks of the source stand now though not in their old order: each
 * unit (by its number) that was not found in place but whose nodes are all
 * held, together, somewhere the other blocks do not claim. The first such
 * place is taken, so identical blocks (a divider) are told apart by order. */
function findMoves<N>(units: readonly Unit<N>[], placement: ReadonlyMap<number, number>, current: readonly N[], eq: (a: N, b: N) => boolean): Map<number, number> {
  const moved = new Map<number, number>();
  const lost = units.filter((u, ui) => !placement.has(ui) && u.nodes.length > 0).length;
  if (lost === 0 || lost * current.length > MAX_MOVE_WORK) return moved;
  const taken = new Uint8Array(current.length);
  units.forEach((u, ui) => {
    const at = placement.get(ui);
    if (at !== undefined) taken.fill(1, at, at + u.nodes.length);
  });
  units.forEach((u, ui) => {
    const size = u.nodes.length;
    if (size === 0 || placement.has(ui)) return;
    for (let at = 0; at + size <= current.length; at++) {
      if (taken[at] === 1 || !u.nodes.every((node, j) => taken[at + j] === 0 && eq(node, current[at + j]!))) continue;
      moved.set(ui, at);
      taken.fill(1, at, at + size);
      return;
    }
  });
  return moved;
}

/** The plan when some blocks moved: every block that is held whole keeps its
 * source, in the order they stand now, and the rest is written afresh in the
 * gaps between them. An edited block waits for the gap after the block that
 * stood before it and stayed in order, as it would without any move. */
function planMoved<N>(units: readonly Unit<N>[], placement: ReadonlyMap<number, number>, moved: ReadonlyMap<number, number>, current: readonly N[]): Segment<N>[] {
  const pins = [...placement, ...moved].map(([ui, at]) => ({ ui, at, end: at + units[ui]!.nodes.length })).sort((a, b) => a.at - b.at);
  const waiting = new Map<number, Unit<N>[]>();
  let after = 0;
  units.forEach((u, ui) => {
    const at = placement.get(ui);
    if (at !== undefined) {
      after = at + u.nodes.length;
      return;
    }
    if (!moved.has(ui)) waiting.set(after, [...(waiting.get(after) ?? []), u]);
  });
  const segments: Segment<N>[] = [];
  let cursor = 0;
  for (const pin of pins) {
    planHole(segments, waiting.get(cursor) ?? [], cursor, pin.at);
    segments.push({ kind: "verbatim", unit: units[pin.ui]!, from: pin.at, to: pin.end });
    cursor = pin.end;
  }
  planHole(segments, waiting.get(cursor) ?? [], cursor, current.length);
  return segments;
}

/** Units between two intact blocks, and the current nodes that stand there:
 * edited units take their share of those nodes in order, the last takes any
 * extra; blocks the editor cannot show stay verbatim. */
function planHole<N>(segments: Segment<N>[], units: readonly Unit<N>[], from: number, to: number): void {
  const visible = units.filter((u) => u.nodes.length > 0);
  if (visible.length === 0 && to > from) segments.push({ kind: "fresh", gap: null, from, to });
  let pos = from;
  let v = 0;
  for (const u of units) {
    if (u.nodes.length === 0) {
      segments.push({ kind: "verbatim", unit: u, from: pos, to: pos });
      continue;
    }
    const last = ++v === visible.length;
    const take = last ? to - pos : Math.min(u.nodes.length, to - pos);
    // The codec may keep the old bytes of what did not change in it.
    segments.push({ kind: "fresh", gap: u.gap, from: pos, to: pos + take, was: u });
    pos += take;
  }
}

function writeFresh<N>(codec: MarkdownCodec<N>, seg: Fresh<N>, current: readonly N[], eol: string, parse: (src: string) => N[]): Written {
  const nodes = current.slice(seg.from, seg.to).filter((n) => !isBlank(codec, n));
  if (nodes.length === 0) return { text: "", checked: true };
  let own: string | null = null;
  const written = () =>
    (own ??= codec
      .serialize(nodes)
      .replace(/^(?:[ \t]*\r?\n)+/, "")
      // Not `/\s+$/`: it tries again from every space of a table's columns.
      .trimEnd()
      .replace(/\r\n/g, "\n"));
  const refined = seg.was && codec.refine?.({ source: seg.was.src.replace(/\r\n/g, "\n"), was: seg.was.nodes, now: nodes, written, parse });
  const text = refined ?? codec.holding?.(nodes, written(), parse) ?? null;
  return { text: (text ?? written()).replace(/\n/g, eol), checked: text !== null };
}

function render<N>(
  snapshot: Snapshot<N>,
  segments: readonly Segment<N>[],
  whole: boolean,
  /** Set when blocks moved: the blocks' numbers, which tell when one stands after the block it followed. */
  order: Order<N> | null,
  write: Write<N>,
): string {
  const { eol } = snapshot;
  // Whatever comes first starts where the note started, even if the note's
  // first block was deleted and the new first block's gap was a separator.
  const lead = whole ? (snapshot.units[0]?.gap ?? "") : "";
  const out: string[] = [];
  let last: "none" | "verbatim" | "fresh" = "none";
  let before: Unit<N> | null = null;
  /** The block that the last piece was written afresh for. */
  let was: Unit<N> | undefined;
  for (const seg of segments) {
    if (seg.kind === "verbatim") {
      // With blocks moved, or brought by a paste, a block's own gap is the right one only after the block it followed.
      const beside = before?.from === seg.unit.from && (order === null || (before !== null && order.get(seg.unit) === (order.get(before) ?? -2) + 1));
      // The rest of a list goes on with it, also when something was written in what is there of it.
      const goesOn = seg.unit.joins === true && last === "fresh" && was?.from === seg.unit.from;
      const gap = last === "none" ? lead : goesOn ? seg.unit.gap : last === "fresh" || !beside ? ensureBlankLine(seg.unit.gap, eol) : seg.unit.gap;
      out.push(gap + seg.unit.src);
      last = "verbatim";
      before = seg.unit;
      continue;
    }
    const { text } = write(seg);
    if (text === "") continue;
    const gap = last === "none" ? lead : ensureBlankLine(seg.gap ?? eol + eol, eol);
    out.push(gap + text);
    last = "fresh";
    before = null;
    was = seg.was;
  }
  if (!whole) return out.join("");
  // A note that was empty when it was opened ends its first line; blocks a paste brought are not the note's own.
  const needsNewline = last !== "none" && !snapshot.tail.endsWith("\n") && snapshot.units.every((u) => u.from !== undefined);
  return out.join("") + snapshot.tail + (needsNewline ? eol : "");
}

/** Whether two texts begin (-1) or end (1) with the same two lines, in a block of more than that. */
function sameEdge(was: string, now: string, side: 1 | -1): boolean {
  const lines = (text: string) => {
    const all = text.split(/\r?\n/);
    return all.length < 4 ? null : (side < 0 ? all.slice(0, 2) : all.slice(-2)).join("\n");
  };
  const edge = lines(was);
  return edge !== null && edge === lines(now);
}

/** Index ranges [a, b] of segments that reopen with a different top-level
 * structure than the nodes they stand for because a re-serialized run fuses
 * with a neighbour. The run is checked with the visible verbatim block before
 * it and, separately, the one after it, so only a neighbour that really fuses
 * gets re-written. */
function brokenRegions<N>(
  codec: MarkdownCodec<N>,
  snapshot: Snapshot<N>,
  current: readonly N[],
  segments: readonly Segment<N>[],
  parse: (src: string) => N[],
  order: Order<N>,
  gaps: Order<N> | null,
  write: Write<N>,
): [number, number][] {
  const reopensSame = (a: number, b: number) => {
    const region = segments.slice(a, b + 1);
    const got = parse(render(snapshot, region, false, gaps, write));
    const expected = current.slice(region[0]!.from, region[region.length - 1]!.to).filter((n) => !isBlank(codec, n));
    return got.length === expected.length && got.every((n, x) => codec.typeOf(n) === codec.typeOf(expected[x]!));
  };
  const isVisibleVerbatim = (s: Segment<N> | undefined): s is Extract<Segment<N>, { kind: "verbatim" }> => s?.kind === "verbatim" && s.unit.nodes.length > 0;
  /** An empty line left where a block was taken away, or nothing at all: the blocks on both sides of it stand together. */
  const isNothing = (s: Segment<N>) => s.kind === "fresh" && write(s).text === "";
  const shown = (a: number, b: number) => current.slice(segments[a]!.from, segments[b]!.to).filter((n) => !isBlank(codec, n));
  /** Where the text of a piece begins: at the start of its line, or further in, where a list above would take it in. */
  const inset = (i: number) => {
    const seg = segments[i]!;
    const [gap, text] = seg.kind === "verbatim" ? [seg.unit.gap, seg.unit.src] : [seg.gap ?? "", write(seg).text];
    return /[ \t]$/.test(gap) || /^\s/.test(text);
  };
  /** Whether an empty line after the pieces up to `b` ends them, so that what follows it, from piece `c` on, cannot run into them. */
  const ended = (a: number, b: number, c: number) => {
    const last = shown(a, b).at(-1);
    let first = c;
    while (first < segments.length - 1 && isNothing(segments[first]!)) first++;
    const next = inset(first) ? undefined : shown(first, first)[0];
    return last !== undefined && codec.ends?.(last, next) === true;
  };

  const broken: [number, number][] = [];
  for (let i = 0; i < segments.length; i++) {
    if (segments[i]!.kind !== "fresh") continue;
    let j = i;
    while (segments[j + 1]?.kind === "fresh") j++;
    if (segments.slice(i, j + 1).every(isNothing)) {
      i = j;
      continue;
    }
    const only = i === j ? (segments[i] as Fresh<N>) : null;
    const sure = only !== null && write(only).checked;
    /** Beside the block it always stood beside, with the same line there: nothing new can fuse. */
    const settled = (beside: Unit<N>, by: 1 | -1) => sure && only.was !== undefined && order.get(beside) === (order.get(only.was) ?? NaN) + by && sameEdge(only.was.src, write(only).text, by);
    // The run in stretches, each ended by the empty line after it: only what is in one can run together.
    const stretches: [number, number][] = [[i, i]];
    for (let k = i + 1; k <= j; k++) {
      const last = stretches[stretches.length - 1]!;
      if (ended(last[0], k - 1, k)) stretches.push([k, k]);
      else last[1] = k;
    }
    const failed = stretches.filter(([a, b]) => !(a === b && write(segments[a] as Fresh<N>).checked) && !reopensSame(a, b));
    if (failed.length > 0) {
      // Pieces of the run, written separately, may fuse with each other: write
      // them as one. A single piece that fails on its own is the editor's
      // limit, not a fusion, and re-writing neighbours would only spread it.
      broken.push(...failed.filter(([a, b]) => b > a));
    } else {
      const [before, after] = [segments[i - 1], segments[j + 1]];
      const [first, last] = [stretches[0]![1], stretches[stretches.length - 1]![0]];
      if (isVisibleVerbatim(before) && !ended(i - 1, i - 1, i) && !settled(before.unit, -1) && !reopensSame(i - 1, first)) broken.push([i - 1, first]);
      if (isVisibleVerbatim(after) && !ended(last, j, j + 1) && !settled(after.unit, 1) && !reopensSame(last, j + 1)) broken.push([last, j + 1]);
    }
    i = j;
  }
  // Blocks copied from the source that now stand together without having stood together (one was moved, or a
  // block between them was taken away) may fuse as well: two lists with the same marker become one.
  let before = -1;
  for (let i = 0; i < segments.length; i++) {
    const seg = segments[i]!;
    if (isNothing(seg)) continue;
    if (!isVisibleVerbatim(seg)) {
      before = -1;
      continue;
    }
    const prev = segments[before];
    if (prev && isVisibleVerbatim(prev) && order.get(seg.unit) !== (order.get(prev.unit) ?? -2) + 1) {
      const apart = prev.unit.from !== seg.unit.from || ensureBlankLine(seg.unit.gap, snapshot.eol) === seg.unit.gap;
      if (!(apart && ended(before, before, i)) && !reopensSame(before, i)) broken.push([before, i]);
    }
    before = i;
  }
  return broken;
}

/** Re-serializes each broken region as one piece, so the serializer sees the
 * blocks side by side. Overlapping regions merge first. The next pass checks
 * the merged piece against its own new neighbours. */
function widen<N>(segments: readonly Segment<N>[], broken: readonly [number, number][]): Segment<N>[] {
  const merged: [number, number][] = [];
  for (const [a, b] of [...broken].sort((x, y) => x[0] - y[0])) {
    const last = merged[merged.length - 1];
    if (last && a <= last[1]) last[1] = Math.max(last[1], b);
    else merged.push([a, b]);
  }
  const out = [...segments];
  // Right to left, so earlier indices stay valid.
  for (const [a, b] of merged.reverse()) {
    const first = out[a]!;
    const gap = first.kind === "verbatim" ? first.unit.gap : first.gap;
    const was = together(out.slice(a, b + 1));
    out.splice(a, b - a + 1, { kind: "fresh", gap, from: first.from, to: out[b]!.to, ...(was ? { was } : {}) });
  }
  return out;
}

/** The blocks some neighbouring pieces were, as one stretch of the source; null when one of them is new. */
function together<N>(pieces: readonly Segment<N>[]): Unit<N> | null {
  const units = pieces.map((p) => (p.kind === "verbatim" ? p.unit : p.was));
  if (units.some((u) => u === undefined)) return null;
  const all = units as Unit<N>[];
  return { gap: all[0]!.gap, src: all.map((u, i) => (i > 0 ? u.gap : "") + u.src).join(""), nodes: all.flatMap((u) => u.nodes) };
}

/** Re-serialized text must never touch its neighbour: a paragraph that used
 * to be a heading would otherwise merge into the next line. */
function ensureBlankLine(gap: string, eol: string): string {
  const breaks = gap.match(/\r?\n/g)?.length ?? 0;
  if (breaks >= 2) return gap;
  return gap + eol.repeat(2 - breaks);
}
