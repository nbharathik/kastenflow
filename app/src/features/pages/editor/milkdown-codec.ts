// The lossless layer's view of a live Milkdown editor: its own remark parser
// for block positions, its parser and serializer for everything else.

import { parserCtx, remarkCtx, schemaCtx, serializerCtx } from "@milkdown/kit/core";
import type { Ctx } from "@milkdown/kit/ctx";
import type { MarkType, Node, NodeType, Schema } from "@milkdown/kit/prose/model";
import { ParserState } from "@milkdown/kit/transformer";

import type { BlockRange, MarkdownCodec } from "../markdown/lossless";
import { holdsOnlyName } from "./blocks/block-name";
import { htmlBlockValue, type MdNode } from "./blocks/mdast";
import { findToggles } from "./blocks/toggle";
import { isList } from "./clipboard/fit";
import { columnsEnabled, findColumns } from "./columns/remark";
import { hasItems, hasLinesOnly, sameBlocks, spacedOut, withoutBlankLines } from "./content";
import { knownText, withKnownTexts } from "./columns/known-text";
import { findPagesViews } from "./pages-view/remark";
import { refine } from "./refine";
import { withoutTaskSpace } from "./task-space";
import { withoutDeep } from "./too-deep";

/** Top-level nodes of a document, in order. */
export function topLevel(doc: Node): Node[] {
  const nodes: Node[] = [];
  doc.forEach((n) => void nodes.push(n));
  return nodes;
}

/** An empty line: the page shows it and the file does not have it. */
export const isBlankNode = (n: Node): boolean => n.type.name === "paragraph" && (n.childCount === 0 || holdsOnlyName(n));
/** Blocks that an empty line ends. Quotes with a list in them, code and HTML can go on after it, and a list with another list. */
const ENDED = new Set(["paragraph", "heading", "table", "block_name_line"]);
/** In the measure of the document, about a character each. */
const LONG_NODE = 4_000;

/** A block's place in the text, and which of the tree's children it is. */
interface Span extends BlockRange {
  from: number;
  to: number;
}

function rangesOf(children: MdNode[], markdown: string): Span[] {
  const offsets = (child: MdNode) => {
    const start = child.position?.start.offset;
    const end = child.position?.end.offset;
    if (start === undefined || end === undefined) throw new Error(`no position on ${child.type}`);
    return { start, end };
  };
  // A toggle is several top-level siblings in Markdown but one block to edit.
  const toggles = new Map(findToggles(children, htmlBlockValue).map((t) => [t.start, t.end]));
  // So is a columns block, markers and all (unless a column's own blocks are being read).
  const columns = new Map((columnsEnabled() ? findColumns(children, htmlBlockValue) : []).map((c) => [c.start, c.end]));
  // And a view of pages: its comments with the list between them.
  const views = new Map(findPagesViews(children, markdown).map((v) => [v.start, v.end]));
  const ranges: Span[] = [];
  for (let i = 0; i < children.length; i++) {
    const child = children[i]!;
    const last = columns.get(i) ?? toggles.get(i) ?? views.get(i) ?? i;
    const context = child.type === "definition" || child.type === "footnoteDefinition";
    ranges.push({ start: offsets(child).start, end: offsets(children[last]!).end, context, from: i, to: last + 1 });
    i = last;
  }
  return ranges;
}

type Reader = NodeType | MarkType;
/** What a schema reads Markdown with, in the order the kit asks. */
const readers = new WeakMap<Schema, Reader[]>();
function readersOf(schema: Schema): Reader[] {
  let all = readers.get(schema);
  if (!all) readers.set(schema, (all = Object.values({ ...schema.nodes, ...schema.marks })));
  return all;
}

/** `tree` in the editor's blocks, as the kit's own parser makes them. That one gathers all blocks and marks of the schema again for
 * every word and link, a sixth of the time a long page takes to read; here they are gathered once. */
function built(schema: Schema, tree: MdNode): Node {
  const all = readersOf(schema);
  const state = new ParserState(schema);
  state.next = (nodes = []) => {
    for (const node of Array.isArray(nodes) ? nodes : [nodes]) {
      const type = all.find((one) => one.spec.parseMarkdown!.match(node));
      if (!type) throw new Error(`Nothing reads ${node.type}`);
      type.spec.parseMarkdown!.runner(state, node, type as never);
    }
    return state;
  };
  state.next(tree as never);
  return state.toDoc();
}

/** `serializer` is the editor's own unless given: the serializer keeps one state, so a
 * serializer step that must write other nodes (a columns block) brings its own. */
export function milkdownCodec(ctx: Ctx, serializer: (doc: Node) => string = ctx.get(serializerCtx)): MarkdownCodec<Node> {
  const parser = ctx.get(parserCtx);
  const remark = ctx.get(remarkCtx);
  const schema = ctx.get(schemaCtx);

  const write = (nodes: Node[]) => serializer(schema.topNodeType.create(null, nodes.map(withoutTaskSpace).map(withoutBlankLines)));

  const treeOf = (markdown: string) => withoutDeep((remark.parse(markdown) as unknown as { children: MdNode[] }).children, markdown);

  return {
    blockRanges: (markdown) => rangesOf(treeOf(markdown), markdown),
    read(markdown) {
      const children = treeOf(markdown);
      const ranges = rangesOf(children, markdown);
      const context = ranges.filter((r) => r.context).flatMap((r) => children.slice(r.from, r.to));
      /** What the page shows for `blocks`: the editor's own steps and schema, over text taken apart already. */
      const shown = (blocks: MdNode[]): Node[] => {
        // The steps change what they are given: definitions are shown more than once.
        const root = { type: "root", children: context.length === 0 ? blocks : blocks.map((block) => structuredClone(block)) };
        return topLevel(built(schema, remark.runSync(root as never, markdown) as unknown as MdNode)).map(withoutTaskSpace);
      };
      const count = (nodes: Node[]) => nodes.filter((n) => !isBlankNode(n)).length;
      let contextCount: number | null = null;
      return ranges.map((range) => {
        const blocks = children.slice(range.from, range.to);
        // What cannot be drawn is kept as it is and shown as nothing, rather than being lost.
        try {
          // A reference reads its definition, which may stand anywhere on the page.
          if (range.context || context.length === 0 || !markdown.slice(range.start, range.end).includes("[")) return { ...range, nodes: shown(blocks) };
          contextCount ??= count(shown(context));
          const all = shown([...blocks, ...context]).filter((n) => !isBlankNode(n));
          return { ...range, nodes: all.slice(0, all.length - contextCount) };
        } catch {
          return { ...range, nodes: [] };
        }
      });
    },
    // A to-do's text never starts with a space on the page, as on the file (see task-space.ts), so what is
    // shown is what a save and a reopen give back.
    parse: (markdown) => topLevel(parser(markdown)).map(withoutTaskSpace),
    // A block that moved into a column, or out of one, is written as it was read.
    serialize: (nodes) => withKnownTexts(nodes, write, (markdown) => topLevel(parser(markdown)), isBlankNode) ?? write(nodes),
    eq: (a, b) => a.eq(b),
    typeOf: (n) => n.type.name,
    isBlank: isBlankNode,
    ends: (n, next) => ENDED.has(n.type.name) || (isList(n) && next !== undefined && ENDED.has(next.type.name)),
    long: (n) => n.nodeSize > LONG_NODE && ENDED.has(n.type.name),
    sure: (n) => n.type.name === "table" || (isList(n) && hasLinesOnly(n)),
    contentOf: (n) => n.textBetween(0, n.content.size, "\n", (leaf) => JSON.stringify(leaf.attrs)),
    // What stands in an item is written close together: should two blocks of it run together, all get an empty line between them.
    holding(nodes, written, parse) {
      if (!nodes.some(hasItems)) return null;
      const holds = (text: string) => sameBlocks(parse(text).filter((n) => !isBlankNode(n)), nodes);
      if (holds(written)) return written;
      const spaced = write(nodes.map(spacedOut)).trim();
      return holds(spaced) ? spaced : null;
    },
    // A block the editor changed keeps the bytes of what did not change in it.
    refine: (change) => (change.now.some((node) => knownText(node) !== null) ? null : refine(change, write)),
  };
}
