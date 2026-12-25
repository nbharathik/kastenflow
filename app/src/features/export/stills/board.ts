// A whiteboard in a page: the whole board as one picture, and its words as a list after it when a page of paper is too small for them.

import { readPage, type Block, type Resolver } from "@kastenflow/web-viewer/render";

import type { BoardNode, BoardView } from "../../../lib/vault/types";
import { flowKind, type FlowKind } from "../../boards/canvas/model/flow";
import { shownRect } from "../../boards/canvas/model/geometry";
import { boardOutline } from "../../boards/canvas/model/outline-export";
import { splitFrontmatter } from "../../pages/markdown/frontmatter";
import { titleOf } from "../../workspace/names";
import { noteAt } from "../../workspace/tree";
import { cleanSvg } from "../clean-svg";
import { fileStem } from "../names";
import { measured, pictureType, redrawn } from "../pictures";
import type { Asset, Still } from "../types";
import { boardSvg } from "./board-svg";
import type { Seen } from "./board-nodes";
import { bytesOf, counted, fileNameOf, listed, missing } from "./parts";
import type { StillContext, Thing } from "./registry";

/** The room for a picture on a page of A4 with its margins, in CSS pixels. */
const PAPER = { width: 640, height: 900 };
/** The board's words are 13 to 16 pixels; drawn smaller than this share of it they are hard to read on paper. */
const READABLE = 0.55;
/** A picture on the board heavier than this goes in drawn anew, no larger than it is shown. */
const HEAVY = 400_000;

const COUNTS: readonly [FlowKind, string, string][] = [
  ["section", "section", "sections"],
  ["card", "note", "notes"],
  ["sticky", "sticky", "stickies"],
  ["shape", "shape", "shapes"],
  ["image", "picture", "pictures"],
  ["diagram", "diagram", "diagrams"],
  ["link", "web link", "web links"],
  ["board", "whiteboard", "whiteboards"],
  ["file", "file", "files"],
  ["drawing", "drawing", "drawings"],
];

/** "A whiteboard with 2 sections, 5 notes and 1 connection." */
export function boardWords(board: Pick<BoardView, "nodes" | "edges">): string {
  if (board.nodes.length === 0) return "An empty whiteboard.";
  const kinds = board.nodes.map(flowKind);
  const parts = COUNTS.flatMap(([kind, one, many]) => {
    const count = kinds.filter((k) => k === kind).length;
    return count > 0 ? [counted(count, one, many)] : [];
  });
  return `A whiteboard with ${listed([...parts, ...(board.edges.length > 0 ? [counted(board.edges.length, "connection")] : [])])}.`;
}

/** Bytes as an address inside the picture itself: one shown as a picture loads nothing from outside. */
export function dataAddress(asset: Pick<Asset, "bytes" | "type">): string {
  let binary = "";
  for (let i = 0; i < asset.bytes.length; i += 0x8000) binary += String.fromCharCode(...asset.bytes.subarray(i, i + 0x8000));
  return `data:${asset.type};base64,${btoa(binary)}`;
}

const svgAddress = (text: string): string => dataAddress({ bytes: bytesOf(cleanSvg(text)), type: "image/svg+xml" });

async function pictureOf(node: BoardNode, ctx: StillContext): Promise<string | undefined> {
  const path = node.file!;
  const type = pictureType(path);
  if (!type) return undefined;
  const bytes = await ctx.client.readAsset(path);
  if (type === "image/svg+xml") return svgAddress(new TextDecoder().decode(bytes));
  if (bytes.length <= HEAVY) return dataAddress({ bytes, type });
  const asset = await measured({ bytes, type, name: fileNameOf(path) });
  const scale = asset.width && asset.height ? Math.min(1, 2 * Math.max(node.width / asset.width, node.height / asset.height)) : 1;
  const smaller = await redrawn(asset, type === "image/jpeg" ? "image/jpeg" : "image/png", scale);
  return dataAddress(smaller && smaller.bytes.length < bytes.length ? smaller : asset);
}

/** What the things on the board show that has to be read. */
async function look(board: BoardView, ctx: StillContext): Promise<Map<string, Seen>> {
  const seen = new Map<string, Seen>();
  for (const node of board.nodes) {
    ctx.signal?.throwIfAborted();
    if (!node.file) continue;
    try {
      const kind = flowKind(node);
      if (kind === "card") {
        const note = noteAt(ctx.notes, node.file);
        if (note) seen.set(node.id, { note, ...(node.size === "expanded" ? { body: splitFrontmatter((await ctx.client.read(note.path)).text).body } : {}) });
      } else if (kind === "image") {
        const picture = await pictureOf(node, ctx);
        if (picture) seen.set(node.id, { picture });
      } else if (kind === "diagram") {
        const svg = await ctx.client.diagramPreview(node.file);
        if (svg) seen.set(node.id, { picture: svgAddress(svg) });
      } else if (kind === "board") {
        const inner = await ctx.client.board(node.file);
        seen.set(node.id, { title: inner.title, boxes: inner.nodes.map((n) => ({ ...shownRect(n), kind: n.kind, ...(n.color ? { color: n.color } : {}) })) });
      }
    } catch {
      // The thing's box stands there with its name, as on the board while a file cannot be read.
      ctx.signal?.throwIfAborted();
    }
  }
  return seen;
}

/** Text of several lines on one, without the marks of its lists and headings. */
const flat = (text: string): string =>
  text
    .split(/\r?\n/)
    .map((line) => line.replace(/^\s*(?:#{1,6}|>|[-*+](?:\s+\[[ xX]\])?|\d+[.)])\s+/, "").trim())
    .filter(Boolean)
    .join(" / ");

const noteTitle = (path: string, ctx: Pick<StillContext, "notes">): string | undefined => {
  const note = noteAt(ctx.notes, path);
  return note && titleOf(note);
};

/** Everything the board says, section by section, as lists; a section's name is bold and no heading, which are the page's own. */
export function outlineBlocks(board: Pick<BoardView, "nodes">, ctx: Pick<StillContext, "notes">): Block[] {
  const nodes = board.nodes.map((node) => (node.kind === "text" && !node.draw ? { ...node, text: flat(node.text ?? "") } : node));
  // Its title is the figure's caption already.
  const text = boardOutline("", nodes, (file, title) => `[[${file}|${noteTitle(file, ctx) ?? title ?? fileNameOf(file)}]]`).text.replace(/^#\s*\n/, "");
  const resolver: Resolver = {
    wiki(target) {
      const note = noteAt(ctx.notes, target);
      if (note) return { to: "note", path: note.path, title: titleOf(note) };
      return target.endsWith(".canvas") ? { to: "file", path: target, kind: "board", title: fileNameOf(target) } : { to: "nowhere", title: target };
    },
    link: (href) => ({ to: "nowhere", title: href }),
    picture: () => ({ from: "nowhere" }),
  };
  return readPage(text, resolver).blocks.map((block) => (block.type === "heading" ? { type: "paragraph", children: [{ type: "strong", children: block.children }] } : block));
}

export async function stillOf(thing: Thing, ctx: StillContext): Promise<Still> {
  const path = thing.target?.to === "file" ? thing.target.path : "";
  const title = thing.target?.to === "file" ? thing.target.title : thing.label;
  let board: BoardView;
  try {
    board = await ctx.client.board(path);
  } catch (err) {
    if (!(await ctx.client.boards()).some((b) => b.path === path)) return missing("whiteboard", title.replace(/\.canvas$/, ""));
    throw err;
  }
  const description = boardWords(board);
  const drawn = boardSvg(board, await look(board, ctx), ctx.theme, description);
  if (!drawn) return { title: board.title, description };
  const share = Math.min(1, PAPER.width / drawn.width, PAPER.height / drawn.height);
  const outline = drawn.cut || share < READABLE ? outlineBlocks(board, ctx) : [];
  return {
    title: board.title,
    description,
    picture: { bytes: bytesOf(drawn.svg), type: "image/svg+xml", name: `${fileStem(board.title)}.svg`, width: drawn.width, height: drawn.height },
    ...(outline.length > 0 ? { blocks: outline } : {}),
  };
}
