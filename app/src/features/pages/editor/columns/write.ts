// A columns node as Markdown. The markers and the blocks nobody touched are
// copied from the block's original source (kept on the node, out of sight of
// `eq`); the rest is written by the editor's serializer. Whatever comes out is
// checked: if it would not reopen as the same columns, the canonical form is
// written instead.

import { remarkCtx, schemaCtx } from "@milkdown/kit/core";
import type { Ctx } from "@milkdown/kit/ctx";
import type { Node } from "@milkdown/kit/prose/model";
import { SerializerState } from "@milkdown/kit/transformer";

import { contextualParser } from "../../markdown/codec";
import { loadMarkdown, saveMarkdown, type MarkdownCodec } from "../../markdown/lossless";
import type { MdNode } from "../blocks/mdast";
import { milkdownCodec } from "../milkdown-codec";
import { remembering } from "../../markdown/recent";
import { rememberLater, rememberText } from "./known-text";
import { markerRanges, withoutColumns } from "./remark";
import { composeColumns, splitSource, type OriginalColumns } from "./serialize";
import { contextOf, sourceOf } from "./source";

/** A column's blocks, written afresh: canonical Markdown, no blank paragraphs. */
function fresh(codec: MarkdownCodec<Node>, column: Node): string {
  const nodes = blocksOf(codec, column);
  return nodes.length === 0 ? "" : withoutColumns(() => codec.serialize(nodes)).trim();
}

/** A column's blocks without the empty paragraph a column with nothing in it holds. */
function blocksOf(codec: MarkdownCodec<Node>, column: Node): Node[] {
  const nodes: Node[] = [];
  column.forEach((n) => {
    if (!codec.isBlank?.(n)) nodes.push(n);
  });
  return nodes;
}

/** A column's blocks, written from its original text where the blocks are unchanged. */
function patched(codec: MarkdownCodec<Node>, column: Node, core: string, context: string): string {
  const nodes = blocksOf(codec, column);
  if (nodes.length === 0) return "";
  // The column's text is read the way the page read it: with the page's link and footnote
  // definitions, or an untouched block with a reference link would differ and be rewritten.
  const reader = readerOf(codec, context);
  try {
    return withoutColumns(() => saveMarkdown(reader, loadMarkdown(reader, core).snapshot, nodes)).trim();
  } catch {
    return fresh(codec, column);
  }
}

/** The markers and column texts of a columns block's own source, read once per editor and source. */
const originals = new WeakMap<Ctx, (src: string) => OriginalColumns | null>();
function originalOf(ctx: Ctx, src: string): OriginalColumns | null {
  if (src === "") return null;
  let read = originals.get(ctx);
  if (!read) {
    read = remembering(8, (text) => {
      try {
        const { children } = ctx.get(remarkCtx).parse(text) as unknown as { children: MdNode[] };
        const marks = markerRanges(children);
        return marks ? splitSource(text, marks) : null;
      } catch {
        return null;
      }
    });
    originals.set(ctx, read);
  }
  return read(src);
}

/** Whether `text` reopens as one columns block with the same columns holding the same kinds of blocks. */
function reopensAs(codec: MarkdownCodec<Node>, text: string, node: Node): boolean {
  try {
    const got = codec.parse(text).filter((n) => !codec.isBlank?.(n));
    const one = got[0];
    if (got.length !== 1 || !one || one.type !== node.type || one.childCount !== node.childCount || one.attrs.ratio !== node.attrs.ratio) return false;
    const kinds = (column: Node) => blocksOf(codec, column).map((n) => n.type.name).join();
    for (let i = 0; i < node.childCount; i++) if (kinds(one.child(i)) !== kinds(node.child(i))) return false;
    return true;
  } catch {
    return false;
  }
}

/** The codec for a column's blocks. The editor's serializer is busy writing the columns block
 * itself and keeps one state, so the blocks are written by a serializer of their own. */
const codecs = new WeakMap<Ctx, MarkdownCodec<Node>>();
function nestedCodec(ctx: Ctx): MarkdownCodec<Node> {
  let codec = codecs.get(ctx);
  if (!codec) {
    codec = milkdownCodec(ctx, SerializerState.create(ctx.get(schemaCtx), ctx.get(remarkCtx)));
    codecs.set(ctx, codec);
  }
  return codec;
}

/** The blocks of a loaded columns block know their Markdown, once one of them is asked for it. */
export function rememberColumns(ctx: Ctx, columns: Node): void {
  const blocks: Node[] = [];
  columns.forEach((column) => column.forEach((block) => void blocks.push(block)));
  rememberLater(blocks, () => {
    const original = originalOf(ctx, sourceOf(columns));
    const codec = nestedCodec(ctx);
    columns.forEach((column, _offset, i) => {
      const units = original?.bodies[i] ? unitsOf(codec, original.bodies[i]!.core, contextOf(columns)) : [];
      const shown = blocksOf(codec, column);
      if (units.some((u) => u.nodes.length !== 1) || units.length !== shown.length) return;
      units.forEach((u, at) => void (u.nodes[0]!.eq(shown[at]!) && rememberText(shown[at]!, u.src)));
    });
  });
}

const readerOf = (codec: MarkdownCodec<Node>, context: string) => (context === "" ? codec : { ...codec, read: undefined, parse: contextualParser(codec, context) });

/** The blocks of a column's text, each with its source. */
function unitsOf(codec: MarkdownCodec<Node>, core: string, context: string) {
  try {
    return withoutColumns(() => loadMarkdown(readerOf(codec, context), core).snapshot.units);
  } catch {
    return [];
  }
}

/**
 * The original with a text for each of the columns there are now. While none was added or taken away it is as it was;
 * else a column is known by the blocks still in it, in their old order, and a new one has no text.
 */
function matched(codec: MarkdownCodec<Node>, original: OriginalColumns, columns: readonly Node[], context: string): OriginalColumns {
  if (columns.length === original.bodies.length) return original;
  const bodies = original.bodies.map((body) => unitsOf(codec, body?.core ?? "", context).flatMap((u) => u.nodes));
  let from = 0;
  const was = columns.map((column) => {
    const blocks = blocksOf(codec, column);
    const at = bodies.findIndex((nodes, i) => i >= from && nodes.some((node) => blocks.some((block) => block.eq(node))));
    if (at >= 0) from = at + 1;
    return at;
  });
  return {
    ...original,
    bodies: was.map((at) => original.bodies[at]),
    separators: was.slice(1).map((at, i) => (at > 0 && was[i] === at - 1 ? original.separators[at - 1] : undefined)),
  };
}

export function columnsMarkdown(node: Node, ctx: Ctx): string {
  const codec = nestedCodec(ctx);
  const read = originalOf(ctx, sourceOf(node));
  const ratio = String(node.attrs.ratio);
  const columns: Node[] = [];
  node.forEach((c) => void columns.push(c));
  const original = read && matched(codec, read, columns, contextOf(node));
  if (original) {
    const text = composeColumns(
      original,
      ratio,
      columns.map((c, i) => (original.bodies[i] ? patched(codec, c, original.bodies[i]!.core, contextOf(node)) : fresh(codec, c))),
    );
    if (reopensAs(codec, text, node)) return text;
  }
  return composeColumns(null, ratio, columns.map((c) => fresh(codec, c)));
}
