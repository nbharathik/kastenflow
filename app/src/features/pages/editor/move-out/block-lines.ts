// Which lines of the saved page the blocks picked in the editor stand on, for
// moving them to another page. The text itself is moved by the core, byte for
// byte, so a wrong line here would move the wrong words: the saved page is read
// as the editor reads it, every block must be the one the editor shows, and the
// lines found must say what was picked. Whatever does not fit is an error, and
// nothing is moved.

import { remarkCtx } from "@milkdown/kit/core";
import type { Ctx } from "@milkdown/kit/ctx";
import type { Node } from "@milkdown/kit/prose/model";

import type { BlockLines } from "../../../../lib/vault/move-types";
import { contextualParser } from "../../markdown/codec";
import { htmlBlockValue, type MdNode } from "../blocks/mdast";
import { isTitle } from "../blocks/titles";
import { findToggles } from "../blocks/toggle";
import { findColumns } from "../columns/remark";
import type { BlocksAt } from "../menus/block-range";
import { blocksIn } from "../menus/block-range";
import { isList } from "../menus/units";
import { milkdownCodec } from "../milkdown-codec";

export type LinesFound = { lines: BlockLines } | { error: string };

const CHANGED = "The page changed while the blocks were being moved, so nothing was moved. Try again.";
const NOWHERE = "These blocks can't be moved from where they are. Move them onto the page itself and try again.";

/** What a block says, without its spelling and spaces: its words, and what its links and pictures point at. */
export function wordsOf(node: Node): string {
  const leaf = (n: Node) => (n.type.name === "hardbreak" ? "" : [n.attrs.value, n.attrs.src].filter((v) => typeof v === "string").join());
  return (node.isLeaf ? leaf(node) : node.textBetween(0, node.content.size, "", leaf)).replace(/\s+/g, "");
}

/** An empty line, which Markdown has no way to say. */
const isBlank = (node: Node) => node.type.name === "paragraph" && wordsOf(node) === "";

const HOLDERS = new Set(["doc", "toggle", "column", "bullet_list", "ordered_list"]);
const AROUND = new Set([...HOLDERS, "columns", "list_item"]);

/** Whether the picked blocks stand where whole lines of the file are theirs: on the page, in a toggle or a column, or as items of a
 * list. In a callout or a quote every line is the box's too. */
export function canMoveOut(doc: Node, range: BlocksAt): boolean {
  const $from = doc.resolve(range.from);
  if (!HOLDERS.has($from.parent.type.name)) return false;
  for (let depth = 0; depth <= $from.depth; depth++) {
    const node = $from.node(depth);
    if (!AROUND.has(node.type.name)) return false;
    // In an item, only the items of a list under it are lines of their own.
    if (node.type.name === "list_item" && !isList($from.parent)) return false;
  }
  const picked = blocksIn(doc, range);
  return picked.some((node) => !isBlank(node)) && !picked.some(isTitle);
}

/** Markdown siblings as the blocks they show: a toggle is several of them. */
function groupsOf(siblings: MdNode[]): MdNode[][] {
  const toggles = new Map(findToggles(siblings, htmlBlockValue).map((t) => [t.start, t.end]));
  const groups: MdNode[][] = [];
  for (let i = 0; i < siblings.length; i++) {
    const last = toggles.get(i) ?? i;
    groups.push(siblings.slice(i, last + 1));
    i = last;
  }
  return groups;
}

/** The Markdown of each child of `node`, by the child's index (none for an empty line); null when the two do not line up. */
function childrenOf(node: Node, md: MdNode[]): (MdNode[] | undefined)[] | null {
  const kids: Node[] = [];
  node.forEach((kid) => void kids.push(kid));
  /** `groups`, one for each of the children that `counts`, in order. */
  const pair = (groups: MdNode[][], counts: (kid: Node) => boolean) => {
    if (kids.filter(counts).length !== groups.length) return null;
    let next = 0;
    return kids.map((kid) => (counts(kid) ? groups[next++] : undefined));
  };
  const only = md.length === 1 ? md[0]! : null;
  switch (node.type.name) {
    case "bullet_list":
    case "ordered_list":
      return only?.type === "list" ? pair((only.children ?? []).map((item) => [item]), () => true) : null;
    case "list_item":
      return only?.type === "listItem" ? pair((only.children ?? []).filter((c) => c.type === "list").map((list) => [list]), isList) : null;
    case "column":
      return pair(groupsOf(md), (kid) => !isBlank(kid));
    case "toggle": {
      const [span] = findToggles(md, htmlBlockValue);
      return span && span.start === 0 && span.end === md.length - 1 ? pair(groupsOf(md.slice(span.bodyStart, span.end)), (kid) => !isTitle(kid) && !isBlank(kid)) : null;
    }
    case "columns": {
      const [span] = findColumns(md, htmlBlockValue);
      if (!span || span.start !== 0 || span.end !== md.length - 1) return null;
      const cuts = [span.start, ...span.separators, span.end];
      return pair(cuts.slice(1).map((cut, i) => md.slice(cuts[i]! + 1, cut)), () => true);
    }
    default:
      return null;
  }
}

interface Span {
  start: number;
  end: number;
}

/** From the first of `groups` to the end of the last. */
function spanOf(groups: readonly MdNode[][]): Span | null {
  const start = groups[0]?.[0]?.position?.start.offset;
  const end = groups.at(-1)?.at(-1)?.position?.end.offset;
  return start === undefined || end === undefined ? null : { start, end };
}

const newlines = (text: string) => text.split("\n").length - 1;

/** The lines from `start` to `end`, when nothing else stands on them. */
function wholeLines(body: string, { start, end }: Span): BlockLines | null {
  const last = start + body.slice(start, end).trimEnd().length;
  const after = body.indexOf("\n", last);
  if (last === start || body.slice(body.lastIndexOf("\n", start - 1) + 1, start).trim() !== "" || body.slice(last, after < 0 ? undefined : after).trim() !== "") return null;
  const from = newlines(body.slice(0, start));
  return { from, to: from + newlines(body.slice(start, last)) };
}

/** `text` without the indentation its first line has, as it will stand on its own. */
function outdented(text: string): string {
  const indent = /^[ \t]*/.exec(text)![0].length;
  return text.split("\n").map((line) => line.slice(Math.min(indent, /^[ \t]*/.exec(line)![0].length))).join("\n");
}

/** The lines of `body`, the page as saved, that the blocks of `range` in `doc` stand on. */
export function blockLines(ctx: Ctx, doc: Node, range: BlocksAt, body: string): LinesFound {
  if (!canMoveOut(doc, range)) return { error: NOWHERE };
  const codec = milkdownCodec(ctx);
  let units: ReturnType<NonNullable<typeof codec.read>>;
  let tree: MdNode[];
  try {
    units = codec.read!(body);
    tree = (ctx.get(remarkCtx).parse(body) as unknown as { children: MdNode[] }).children;
  } catch {
    return { error: NOWHERE };
  }

  // The saved page and the editor show the same blocks, or a line counted in one is another in the other.
  const saved = units.flatMap((unit) => unit.nodes.filter((node) => !isBlank(node)).map((node) => ({ unit, node })));
  /** Where each top-level block stands among those that are not empty; -1 for an empty one. */
  const places: number[] = [];
  let shown = 0;
  let same = true;
  doc.forEach((node) => {
    if (isBlank(node)) return void places.push(-1);
    const other = saved[shown]?.node;
    same &&= other !== undefined && other.type === node.type && wordsOf(other) === wordsOf(node);
    places.push(shown++);
  });
  if (!same || shown !== saved.length) return { error: CHANGED };

  const $from = doc.resolve(range.from);
  const first = $from.index();
  const indexes = Array.from({ length: range.count }, (_, i) => first + i);
  let span: Span | null = null;
  if ($from.depth === 0) {
    const picked = indexes.map((i) => places[i]!).filter((at) => at >= 0);
    const [a, b] = [picked[0]!, picked.at(-1)!];
    const [head, tail] = [saved[a]!.unit, saved[b]!.unit];
    // A piece of Markdown that shows as several blocks goes whole or not at all.
    if (saved[a - 1]?.unit === head || saved[b + 1]?.unit === tail) return { error: NOWHERE };
    span = { start: head.start, end: tail.end };
  } else {
    const { unit } = saved[places[$from.index(0)]!]!;
    if (saved.filter((one) => one.unit === unit).length !== 1) return { error: NOWHERE };
    let md: MdNode[] | undefined = tree.filter((n) => (n.position?.start.offset ?? -1) >= unit.start && (n.position?.end.offset ?? Infinity) <= unit.end);
    for (let depth = 1; depth < $from.depth && md; depth++) md = childrenOf($from.node(depth), md)?.[$from.index(depth)];
    const kids = md && childrenOf($from.parent, md);
    if (kids) span = spanOf(indexes.flatMap((i) => (kids[i] ? [kids[i]] : [])));
  }
  const lines = span && wholeLines(body, span);
  if (!span || !lines) return { error: NOWHERE };

  // A link or a footnote is read with its definition, which the core copies along when it stands elsewhere on the page.
  const text = outdented(body.split("\n").slice(lines.from, lines.to + 1).join("\n"));
  const elsewhere = units.filter((unit) => unit.context && (unit.end <= span.start || unit.start >= span.end));
  const alone = contextualParser(codec, elsewhere.map((d) => body.slice(d.start, d.end)).join("\n\n"))(text);

  // What stands on those lines says what was picked.
  const says = (nodes: readonly Node[]) => nodes.map(wordsOf).join("");
  return says(alone) === says(blocksIn(doc, range)) ? { lines } : { error: NOWHERE };
}
