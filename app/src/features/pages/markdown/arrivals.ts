// What a large paste brings into an open note while it goes in a part at a
// time (editor/paste-big.ts). The note's snapshot takes in each part as it
// lands, with its own Markdown, as if it had stood in the file: a save then
// copies those blocks like all others, instead of writing and checking the
// whole paste again after every pause in typing. What has not landed yet is
// written where it will stand, so a note saved half-way has all of it.

import { alignSequences } from "./align";
import { isBlank, type MarkdownCodec, type Snapshot, type Unit } from "./codec";
import { loadMarkdown } from "./lossless";

/** One paste on its way in. */
export interface Arrival<N> {
  /** The block the next ones come before; none when they come last in the note. */
  before: Unit<N> | null;
  /** The Markdown of what is not in yet; nothing when all of it is in. */
  readonly rest: () => Rest<N>[];
}

/** Markdown still to come, and the whitespace before it. With `joins` it goes on with the block before it, a long list. */
export interface Rest<N> {
  gap: string;
  src: string;
  joins: boolean;
  /** Its blocks, for a note that is saved with them among its own; none when they are known only once they are read. */
  nodes: readonly N[];
}

/** Blocks with the Markdown they were pasted as, when it was pasted as text. */
export interface Pasted<N> {
  units: readonly Unit<N>[];
  /** The definitions among them. */
  context: string;
}

/** A block this long, in characters, is not read back when it is sure to be what was written. */
const LONG_BLOCK = 20_000;

export class Arrivals<N> {
  private readonly going = new Set<Arrival<N>>();
  private units: readonly Unit<N>[];
  private context: string;

  constructor(
    private readonly codec: MarkdownCodec<N>,
    private readonly opened: Snapshot<N>,
  ) {
    this.units = opened.units;
    this.context = opened.context;
  }

  /** The note as it is to be saved from: what it was opened with, what has landed since, and what is still to come. */
  get snapshot(): Snapshot<N> {
    let units = this.units;
    for (const one of this.going) {
      const more = one.rest().map(({ gap, src, joins, nodes }) => ({ gap: joins ? this.ended(gap) : this.spaced(gap), src: this.ended(src), nodes: [...nodes], from: one, joins }));
      units = put(units, one.before, more);
    }
    return { ...this.opened, units, context: this.context };
  }

  /**
   * A paste has put its first and last blocks in the note. `nodes` are the note's blocks now: those from `from` to `to` came with
   * the paste, or were joined by it, and the next ones will stand before `nodes[seam]` (those from `whole` to there are not
   * complete yet). Null when a block does not read back from the Markdown the editor writes for it: then the paste is saved like
   * anything typed.
   */
  begin(nodes: readonly N[], at: { from: number; whole: number; seam: number; to: number }, rest: Arrival<N>["rest"], own?: { first: Pasted<N> | null; last: Pasted<N> | null }): Arrival<N> | null {
    const { from, whole, seam, to } = at;
    const first = this.takeEnd(nodes.slice(from, whole), own?.first?.units);
    const last = this.takeEnd(nodes.slice(seam, to), own?.last?.units);
    if (!first || !last) return null;
    const arrival: Arrival<N> = { before: null, rest };
    const made = [...first, ...last].map((u) => ({ ...u, gap: this.spaced(u.gap), src: this.ended(u.src), from: arrival }));
    const place = this.placeBefore(nodes, from);
    // The note starts as it did: with whatever stood before its first block.
    if (place === 0 && made[0]) made[0].gap = this.units[0]?.gap ?? "";
    const next = this.units[place] ?? null;
    arrival.before = made[first.length] ?? next;
    this.units = put(this.units, next, made);
    for (const side of [own?.first, own?.last]) this.learn(side?.context);
    this.going.add(arrival);
    return arrival;
  }

  /** The next part of a paste has landed as `nodes`. `own` is its blocks with their own Markdown; with `joins`, its first block went
   * into the one before it (a long list). False when they are not the same blocks: then these are saved like anything typed. */
  land(arrival: Arrival<N>, nodes: readonly N[], own: Pasted<N> | null, joins = false): boolean {
    const made = (own ? this.holding(own.units, nodes, joins ? "grown" : "same") : this.written(nodes))?.map((u) => ({ ...u, src: this.ended(u.src), from: arrival }));
    if (!made) return false;
    const at = arrival.before ? this.units.indexOf(arrival.before) : this.units.length;
    const grown = joins ? this.units[at - 1] : undefined;
    const [first, ...later] = made;
    const others = later.map((u) => ({ ...u, gap: this.spaced(u.gap) }));
    if (grown && first) {
      const one = { ...grown, src: grown.src + this.ended(first.gap) + first.src, nodes: first.nodes };
      this.units = [...this.units.slice(0, at - 1), one, ...others, ...this.units.slice(at)];
      for (const other of this.going) if (other.before === grown) other.before = one;
    } else {
      this.units = put(this.units, arrival.before, first ? [{ ...first, gap: this.spaced(first.gap) }, ...others] : []);
    }
    this.learn(own?.context);
    return true;
  }

  /** Nothing more comes with this paste. */
  end(arrival: Arrival<N>): void {
    this.going.delete(arrival);
  }

  /** The number of the note's blocks, as it was opened or since, that stand before `nodes[at]`. */
  private placeBefore(nodes: readonly N[], at: number): number {
    const match = alignSequences(this.units.flatMap((u) => u.nodes), nodes, this.codec.eq);
    let place = 0;
    let k = 0;
    this.units.forEach((u, ui) => {
      k += u.nodes.length;
      const stands = u.nodes.length > 0 ? match[k - 1]! : -1;
      if (stands >= 0 && stands < at) place = ui + 1;
    });
    return place;
  }

  /** The blocks at one end of a paste, where one may have joined the line it was pasted in: each with its own Markdown while it is
   * as it was pasted, and with the editor's else. */
  private takeEnd(nodes: readonly N[], own?: readonly Unit<N>[]): Unit<N>[] | null {
    const units = own && this.holding(own, nodes, "any");
    if (!units) return this.written(nodes);
    const out: Unit<N>[] = [];
    for (const [i, unit] of units.entries()) {
      const now = this.alike(own[i]!.nodes, unit.nodes) ? [unit] : this.written(unit.nodes);
      if (!now) return null;
      out.push(...now);
    }
    return out;
  }

  /** `units` with the note's own `nodes` in place of those they were read as; null when these are not the same blocks, or (`any`) not
   * as many. The first may have `grown` from the block it went into. */
  private holding(units: readonly Unit<N>[], nodes: readonly N[], as: "same" | "grown" | "any" = "same"): Unit<N>[] | null {
    const read = units.flatMap((u) => u.nodes);
    if (read.length !== nodes.length || (as !== "any" && !this.alike(read, nodes, as === "grown"))) return null;
    let at = 0;
    return units.map((u) => ({ ...u, nodes: nodes.slice(at, (at += u.nodes.length)) }));
  }

  /** Whether these are the same blocks, with the same in them; the first of `b` may have more before it. */
  private alike(a: readonly N[], b: readonly N[], grown = false): boolean {
    const { typeOf, contentOf } = this.codec;
    return (
      a.length === b.length &&
      a.every((node, i) => {
        if (typeOf(node) !== typeOf(b[i]!)) return false;
        const [was, is] = [contentOf?.(node) ?? "", contentOf?.(b[i]!) ?? ""];
        return grown && i === 0 ? is.endsWith(was) : is === was;
      })
    );
  }

  /** `nodes` as blocks with the Markdown the editor writes for them; null when that does not read as them again. */
  private written(nodes: readonly N[]): Unit<N>[] | null {
    const shown = nodes.filter((node) => !isBlank(this.codec, node));
    if (shown.length === 0) return [];
    const src = this.codec.serialize(shown).trim();
    // A long table or list is all of that text, and reading it again would hold the page.
    if (shown.length === 1 && src.length > LONG_BLOCK && this.codec.sure?.(shown[0]!)) return [{ gap: "", src, nodes: shown }];
    return this.holding(loadMarkdown(this.codec, src).snapshot.units, shown);
  }

  private learn(context = ""): void {
    if (context) this.context = [this.context, context].filter(Boolean).join("\n\n");
  }

  /** At least an empty line, so that a block never runs on into the one before it. */
  private spaced(gap: string): string {
    return this.ended(gap) + this.opened.eol.repeat(Math.max(0, 3 - gap.split("\n").length));
  }

  /** With the note's own line ends. */
  private ended(text: string): string {
    return this.opened.eol === "\n" ? text : text.replace(/\r?\n/g, this.opened.eol);
  }
}

/** `units` with `more` before `next`, or last. */
function put<N>(units: readonly Unit<N>[], next: Unit<N> | null, more: readonly Unit<N>[]): readonly Unit<N>[] {
  const at = next ? units.indexOf(next) : -1;
  return at < 0 ? [...units, ...more] : [...units.slice(0, at), ...more, ...units.slice(at)];
}
