// Copy, cut, paste and duplicate on a board. What is copied is kept in the
// window and goes on the system clipboard with a mark, so a paste knows
// whether the board's things or something copied elsewhere since is the
// newest. It pastes onto this board or another one, with the lines
// between the copied things; the copies get new ids and go in through the
// core's `restore`, one step to undo. A section takes along what it holds. A note's card stays one per board,
// so a card already on the board is left out of a paste. The words of what
// was copied are on the clipboard too, to paste into a page.

import { isPagePath } from "../../../../lib/vault/note-name";
import type { BoardChange, BoardEdge, BoardNode, RawItems } from "../../../../lib/vault/types";
import { noteAt } from "../../../workspace/tree";
import { bounds, holds, rectOf, shownRect, type Rect } from "../model/geometry";
import { clearCorner } from "../model/pasted";
import { freeSpot, type Point } from "../model/placement";
import { asInFile, rawEdge, rawNode } from "../model/raw";
import { carried } from "../model/sections";
import type { BoardController } from "./controller";
import { select, selectedNodes } from "./store";

export interface Copied {
  nodes: BoardNode[];
  edges: BoardEdge[];
  /** Which of them were chosen, when a section among those took along what it holds. */
  chosen?: string[];
  /** What was cut, as the file had it: it is put down with whatever another app keeps on it. */
  inFile?: Promise<RawItems | undefined>;
}

/** What this window copied last, the mark it has on the clipboard, and its words. */
let copied: (Copied & { mark: string; words: string }) | null = null;

/** The things themselves on the clipboard, for the app's other windows. */
const THINGS = "application/x-kasten-board";
/** The mark within the HTML, for a webview that drops types it does not know. */
const MARK = /data-kasten-board="([0-9a-f]+)"/;

const escaped = (text: string) => text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const marked = (mark: string, words: string) => `<div data-kasten-board="${mark}">${words.split("\n").map(escaped).join("<br>")}</div>`;

/** How far a duplicate, or a paste onto the same spot, sits from what it copies. */
const STEP = 24;

export const newId = () => (globalThis.crypto?.randomUUID?.() ?? `${Date.now()}${Math.random()}`).replace(/[^0-9a-f]/gi, "").slice(0, 16);

/** What is selected, and what the sections among it hold, as when they are dragged, with the lines between these things. */
function selection(board: BoardController): Copied {
  const chosen = selectedNodes(board.store.getState()).map((n) => n.id);
  const inside = carried(board.doc.nodes, new Set(chosen));
  const ids = new Set([...chosen, ...inside]);
  const nodes = board.doc.nodes.filter((n) => ids.has(n.id));
  const edges = board.doc.edges.filter((e) => ids.has(e.from) && ids.has(e.to));
  return { nodes, edges, ...(inside.length > 0 ? { chosen } : {}) };
}

/** The nearest corner to `box` where the copies cover nothing. A copied section may lie on no other one either, unless
 * it goes into it whole: each would hold what is in the other. In `view` when there is room in it. */
function cornerFor(board: BoardController, things: Copied, box: Rect, view?: Rect | null): Point {
  const { nodes } = board.doc;
  if (!things.nodes.some((n) => n.kind === "group")) return clearCorner(nodes, box, view);
  return freeSpot(nodes.filter((n) => n.kind !== "group" || n.collapsed || !holds(rectOf(n), box)).map(rectOf), box, view);
}

/** The words of what was copied, one thing a line, for a page. */
function wordsOf(nodes: readonly BoardNode[]): string {
  return nodes
    .map((n) => (n.kind === "file" ? (n.title ?? n.file ?? "") : n.kind === "link" ? (n.url ?? "") : n.kind === "group" ? (n.label ?? "") : n.draw ? "" : (n.text ?? "")))
    .filter(Boolean)
    .join("\n");
}

/** Copies what is selected onto the clipboard of a copy event, or without one (a menu) through the page's own; how many things. */
export function copySelection(board: BoardController, onto?: DataTransfer | null): number {
  const picked = selection(board);
  if (picked.nodes.length === 0) return 0;
  const words = wordsOf(picked.nodes);
  const mark = newId();
  copied = { ...picked, mark, words };
  const html = marked(mark, words);
  if (onto) {
    onto.setData("text/plain", words);
    onto.setData("text/html", html);
    onto.setData(THINGS, JSON.stringify(picked));
  } else {
    // Pasting on this window's boards works from `copied` when the clipboard is refused.
    void writeClipboard(words, html).catch(() => {});
  }
  return picked.nodes.length;
}

async function writeClipboard(words: string, html: string): Promise<void> {
  const clipboard = navigator.clipboard;
  if (!clipboard) return;
  if (typeof ClipboardItem === "undefined" || !clipboard.write) return clipboard.writeText(words);
  const blob = (type: string, text: string) => new Blob([text], { type });
  await clipboard.write([new ClipboardItem({ "text/plain": blob("text/plain", words), "text/html": blob("text/html", html) })]);
}

const sameWords = (a: string, b: string) => a.replace(/\r\n?/g, "\n").trim() === b.replace(/\r\n?/g, "\n").trim();

/** The board's own things on the clipboard, when they are what was copied last; null when something else was. */
export function copiedOn(read: (type: string) => string, files = 0): Copied | null {
  const html = read("text/html");
  const mark = MARK.exec(html)?.[1];
  if (mark && mark === copied?.mark) return copied;
  const things = read(THINGS);
  if (things) {
    try {
      const got = JSON.parse(things) as Partial<Copied>;
      if (Array.isArray(got.nodes) && Array.isArray(got.edges)) return { nodes: got.nodes, edges: got.edges, ...(Array.isArray(got.chosen) ? { chosen: got.chosen } : {}) };
    } catch {
      // Not readable: it is pasted as the words it came with.
    }
  }
  // A webview that keeps only the words: ours when they are the same. Things without words (a drawing) leave nothing at all.
  if (copied && files === 0 && !html && sameWords(read("text/plain"), copied.words)) return copied;
  return null;
}

/** What this window copied last. */
export const lastCopied = (): Copied | null => copied;

/** Copies what is selected and takes it off the board (the notes stay). */
export function cutSelection(board: BoardController, onto?: DataTransfer | null): number {
  const n = copySelection(board, onto);
  if (!n || !copied) return n;
  const changes: BoardChange[] = [{ kind: "remove", ids: copied.nodes.map((node) => node.id) }];
  if (copied.edges.length > 0) changes.unshift({ kind: "unlink", ids: copied.edges.map((e) => e.id) });
  board.store.setState({ menu: null, editing: null });
  copied.inFile = board.commit(changes).then((applied) => applied?.taken);
  return n;
}

/** How many went on, how many cards were on the board already, and how many show a note this vault does not have. */
interface Placed {
  placed: number;
  skipped: number;
  gone: number;
}

/** Puts copies of `from` on the board, moved by `dx`, `dy`, and selects
 * them. Null when the board refused them (it has said so). */
async function place(board: BoardController, from: Copied, dx: number, dy: number): Promise<Placed | null> {
  const onBoard = new Set(board.doc.nodes.filter((n) => n.kind === "file").map((n) => n.file));
  const notes = board.deps.notes();
  // A note that is not in this vault (a copy from another one, or trashed since) has nothing to show.
  const lives = (n: BoardNode) => n.kind !== "file" || !n.file || !isPagePath(n.file) || noteAt(notes, n.file) !== undefined;
  const here = from.nodes.filter(lives);
  const gone = from.nodes.length - here.length;
  const nodes = here.filter((n) => !(n.kind === "file" && onBoard.has(n.file)));
  const skipped = here.length - nodes.length;
  if (nodes.length === 0) return { placed: 0, skipped, gone };
  const ids = new Map(nodes.map((n) => [n.id, newId()]));
  const copies = nodes.map((n) => ({ ...n, id: ids.get(n.id)!, x: Math.round(n.x + dx), y: Math.round(n.y + dy) }));
  const lines = from.edges.filter((e) => ids.has(e.from) && ids.has(e.to)).map((e) => ({ ...e, was: e.id, id: newId(), from: ids.get(e.from)!, to: ids.get(e.to)! }));
  const sized = copies.flatMap((n) => [
    ...(n.kind === "file" && n.size ? [{ kind: "card_size" as const, id: n.id, size: n.size }] : []),
    ...(n.kind === "group" && n.collapsed ? [{ kind: "collapse" as const, id: n.id, collapsed: true }] : []),
    // A copy is free to change; what was cut and put down elsewhere is the same thing, locked as before.
    ...(from.inFile && n.locked ? [{ kind: "lock" as const, ids: [n.id], locked: true }] : []),
  ]);
  const file = await from.inFile;
  const was = new Map([...(file?.nodes ?? []), ...(file?.edges ?? [])].map((item) => [String(item.id), item]));
  const asCut = (raw: Record<string, unknown>, id: string) => asInFile(raw, was.get(id));
  const applied = await board.commit([{ kind: "restore", nodes: copies.map((n, i) => asCut(rawNode(n), nodes[i]!.id)), edges: lines.map((e) => asCut(rawEdge(e), e.was)) }, ...sized]);
  if (!applied) return null;
  const chosen = from.chosen && new Set(from.chosen);
  select(board.store, nodes.filter((n) => !chosen || chosen.has(n.id)).map((n) => ids.get(n.id)!));
  return { placed: copies.length, skipped, gone };
}

/** Pastes copied things, centred on `at` (the pointer, or the middle of the view). */
export async function pasteThings(board: BoardController, things: Copied, at: Point): Promise<void> {
  if (things.nodes.length === 0) return;
  const box = bounds(things.nodes.map(shownRect))!;
  const from = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  // Onto the same spot of the same board, it sits a step down and right.
  const same = things.nodes.every((n) => board.node(n.id)?.x === n.x && board.node(n.id)?.y === n.y);
  const step = same && !things.nodes.some((n) => n.kind === "group") && Math.hypot(at.x - from.x, at.y - from.y) < STEP;
  const corner = step ? { x: box.x + STEP, y: box.y + STEP } : cornerFor(board, things, { ...box, x: at.x - box.width / 2, y: at.y - box.height / 2 }, board.view());
  const [dx, dy] = [corner.x - box.x, corner.y - box.y];
  report(board, await place(board, things, dx, dy));
}

/** Copies what is selected beside itself: a step down and right, a section where it lies on nothing. */
export async function duplicateSelection(board: BoardController): Promise<void> {
  const picked = selection(board);
  const box = bounds(picked.nodes.map(shownRect));
  if (!box) return;
  const corner = picked.nodes.some((n) => n.kind === "group") ? cornerFor(board, picked, box) : { x: box.x + STEP, y: box.y + STEP };
  report(board, await place(board, picked, corner.x - box.x, corner.y - box.y));
}

function report(board: BoardController, done: Placed | null): void {
  if (!done || done.skipped + done.gone === 0) return;
  const { placed, skipped, gone } = done;
  const cards = [skipped ? `${skipped} ${skipped === 1 ? "card is" : "cards are"} on this board already` : "", gone ? `${gone} ${gone === 1 ? "card shows a note that is" : "cards show notes that are"} not in this vault` : ""].filter(Boolean).join(", ");
  board.deps.toast(placed ? `Pasted ${placed}; ${cards}` : skipped ? `A note's card goes on a board once: ${cards}` : `Nothing was pasted: ${cards}`);
}
