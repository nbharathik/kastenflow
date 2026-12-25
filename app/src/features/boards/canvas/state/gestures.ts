// What a person does on a board, each as one batch: writing, colouring,
// sizing, folding, wrapping, connecting, nudging and taking things off.
// Making new things is in making.ts.

import { say } from "../../../../lib/say";
import { colorName } from "../colors";
import type { BoardChange, BoardEnd, BoardNode, BoardSide, LineStyle } from "../../../../lib/vault/types";
import { noteAt } from "../../../workspace/tree";
import { nameOf } from "../model/describe";
import { CARD } from "../model/geometry";
import { Z } from "../model/flow";
import { align, clusterByTag, distribute, tidy, type Alignment, type Axis } from "../model/layout";
import { mindMap } from "../model/mind-map";
import { carried } from "../model/sections";
import type { BoardController } from "./controller";
import { select, selectedEdges, selectedNodes } from "./store";

/** An expanded card is at least this big, to write in. */
export const EXPANDED = { width: 440, height: 380 } as const;

/** Tells a screen reader what a key or a button did, where only the board shows it. */
const said = (words: string) => say(words, { about: "board-did" });

export const selectedIds = (board: BoardController) => selectedNodes(board.store.getState()).map((n) => n.id);

/** Takes the selected nodes off the board and the selected edges away.
 * Notes stay in the vault. */
export function removeSelection(board: BoardController): void {
  const state = board.store.getState();
  const ids = selectedNodes(state).map((n) => n.id);
  const edges = selectedEdges(state).map((e) => e.id);
  removeFromBoard(board, ids, edges);
}

export function removeFromBoard(board: BoardController, ids: string[], edges: string[] = []): void {
  const changes: BoardChange[] = [];
  if (edges.length) changes.push({ kind: "unlink", ids: edges });
  if (ids.length) changes.push({ kind: "remove", ids });
  const gone = board.doc.nodes.filter((n) => ids.includes(n.id));
  // The focus was on a button of the thing, and would go with it.
  const held = document.activeElement?.closest<HTMLElement>(".react-flow__node");
  held?.closest<HTMLElement>(".kasten-board")?.focus({ preventScroll: true });
  board.store.setState({ menu: null, editing: null });
  if (changes.length > 0) say(gone.length === 1 ? `Removed ${nameOf(gone[0]!)}` : gone.length > 1 ? `Removed ${gone.length} things` : edges.length === 1 ? "Removed the connection" : `Removed ${edges.length} connections`);
  void board.commit(changes);
}

/** Moves the selection by a few pixels; key repeats undo as one step. */
export function nudge(board: BoardController, dx: number, dy: number): void {
  const ids = selectedIds(board);
  if (ids.length === 0) return;
  const moving = new Set(ids);
  const all = [...ids, ...carried(board.doc.nodes, moving)];
  const changes = all.flatMap((id): BoardChange[] => {
    const node = board.node(id);
    return node ? [{ kind: "place", id, x: node.x + dx, y: node.y + dy }] : [];
  });
  void board.commit(changes, { group: `nudge:${ids.join(",")}`, within: 1000 });
}

/** A web address as typed: `example.com` means `https://example.com`. */
export const webAddress = (text: string) => (/^[a-z][a-z0-9+.-]*:/i.test(text.trim()) ? text.trim() : `https://${text.trim()}`);

/** A sticky's text, a section's label or a link's address, as its field is left. */
export function setText(board: BoardController, id: string, typed: string): void {
  board.store.setState({ editing: null });
  if (!board.node(id)) return void keepWords(board, id, typed);
  putText(board, id, typed);
}

/** The same with its field still open. */
export function putText(board: BoardController, id: string, typed: string): void {
  const node = board.node(id);
  if (!node) return;
  if (node.kind === "link" && !typed.trim()) return;
  const text = node.kind === "link" ? webAddress(typed) : typed;
  const old = node.kind === "text" ? (node.text ?? "") : node.kind === "group" ? (node.label ?? "") : (node.url ?? "");
  if (text === old || (node.kind !== "text" && text.trim() === old.trim())) return;
  void board.commit([{ kind: "text", id, text }]);
}

/** Words typed on a thing that somebody took off the board meanwhile: they go on a new sticky in its place, to write on in. */
async function keepWords(board: BoardController, id: string, typed: string): Promise<void> {
  const { lost } = board.store.getState();
  if (lost?.id !== id || !typed.trim()) return;
  board.store.setState({ lost: null });
  const applied = await board.commit([{ kind: "sticky", text: typed, x: lost.x, y: lost.y }]);
  const made = applied?.made[0];
  if (!made) return;
  board.deps.toast("What you were writing on was deleted. Your words are on a new sticky");
  select(board.store, [made]);
  board.store.setState({ editing: made });
}

/** Colours nodes and edges; null goes back to the default. */
export function setColor(board: BoardController, ids: string[], color: string | null): void {
  if (ids.length === 0) return;
  said(color === null ? "No colour" : (color.startsWith("#") && colorName(color) === color ? "Own colour" : colorName(color)));
  void board.commit([{ kind: "color", ids, color }]);
}

/** How cards show. Expanding makes a small card big enough to write in. */
export function setCardSize(board: BoardController, ids: string[], size: "title" | "expanded" | null): void {
  const changes: BoardChange[] = [];
  for (const id of ids) {
    const node = board.node(id);
    if (node?.kind !== "file" || (node.size ?? null) === size) continue;
    changes.push({ kind: "card_size", id, size });
    if (size === "expanded" && (node.width < EXPANDED.width || node.height < EXPANDED.height)) {
      changes.push({ kind: "place", id, x: node.x, y: node.y, width: Math.max(node.width, EXPANDED.width), height: Math.max(node.height, EXPANDED.height) });
    }
    // A card made big to write in goes back to a card's size.
    if (size !== "expanded" && node.size === "expanded" && node.width === EXPANDED.width && node.height === EXPANDED.height) {
      changes.push({ kind: "place", id, x: node.x, y: node.y, ...CARD });
    }
  }
  void board.commit(changes);
}

/** Brings things to the front of the others, or sends them to the back. What is chosen is drawn on top of the rest, which would hide where it
 * went, so it shows in its new place at once. */
export function stackNodes(board: BoardController, ids: string[], to: "front" | "back"): void {
  if (ids.length === 0) return;
  const moved = new Set(ids);
  board.store.setState({ menu: null, nodes: board.store.getState().nodes.map((n) => (moved.has(n.id) && n.zIndex === Z.lifted ? { ...n, zIndex: Z.node } : n)) });
  said(to === "front" ? "In front" : "Behind the others");
  void board.commit([{ kind: "stack", ids, to }]);
}

/** Folds a section to its label, or opens it again. */
export function toggleFold(board: BoardController, id: string): void {
  const node = board.node(id);
  if (node?.kind !== "group") return;
  said(node.collapsed ? "Section unfolded" : "Section folded");
  void board.commit([{ kind: "collapse", id, collapsed: !node.collapsed }]);
}

/**
 * Locks the nodes against an assistant's changes (it moves, resizes and rewrites none of them, and a section holding one is not moved
 * by it), or unlocks them when all of them are locked already. The board's owner can still change a locked node.
 */
export function toggleLock(board: BoardController, ids: string[]): void {
  const nodes = ids.map((id) => board.node(id)).filter((n): n is BoardNode => Boolean(n));
  if (nodes.length === 0) return;
  const unlock = nodes.every((n) => n.locked);
  void board.commit([{ kind: "lock", ids: nodes.map((n) => n.id), locked: !unlock }]);
}

/** A section around the nodes, whose label is then written. */
export async function wrapInSection(board: BoardController, ids: string[]): Promise<string | null> {
  board.store.setState({ menu: null });
  if (ids.length === 0) return null;
  const applied = await board.commit([{ kind: "wrap", ids, label: "Section" }]);
  const id = applied?.made[0];
  if (!id) return null;
  select(board.store, [id]);
  board.store.setState({ editing: id });
  return id;
}

/** Connects two nodes, from and to the sides dragged between. */
export function connect(board: BoardController, from: string, to: string, fromSide?: BoardSide | null, toSide?: BoardSide | null): void {
  if (from === to || !board.node(from) || !board.node(to)) return;
  const change: BoardChange = { kind: "connect", from, to };
  if (fromSide) change.fromSide = fromSide;
  if (toSide) change.toSide = toSide;
  void board.commit([change]);
}

export interface EdgeStyle {
  label?: string;
  color?: string;
  fromEnd?: BoardEnd | "";
  toEnd?: BoardEnd | "";
}

export function restyleEdge(board: BoardController, id: string, style: EdgeStyle): void {
  board.store.setState({ editing: null });
  putEdge(board, id, style);
}

/** A label written on a connection that somebody took away meanwhile: it goes on a sticky between the things it joined. */
async function keepLabel(board: BoardController, id: string, label: string): Promise<void> {
  const { lostEdge } = board.store.getState();
  if (lostEdge?.id !== id || !label.trim()) return;
  board.store.setState({ lostEdge: null });
  const ends = [board.node(lostEdge.from), board.node(lostEdge.to)].filter((n): n is BoardNode => Boolean(n));
  const middle = (of: (n: BoardNode) => number) => (ends.length === 0 ? 0 : Math.round(ends.reduce((sum, n) => sum + of(n), 0) / ends.length));
  const applied = await board.commit([{ kind: "sticky", text: label, x: middle((n) => n.x), y: middle((n) => n.y) }]);
  if (applied) board.deps.toast("The connection you were writing on was deleted. Your words are on a sticky");
}

/** The same with the field of its label still open. */
export function putEdge(board: BoardController, id: string, style: EdgeStyle): void {
  if (!board.doc.edges.some((e) => e.id === id)) return void (style.label && keepLabel(board, id, style.label));
  restyleEdges(board, [id], style);
}

/** Several connections at once, one step to undo. */
export function restyleEdges(board: BoardController, ids: readonly string[], style: EdgeStyle): void {
  const wanted = new Set(ids);
  const keys = Object.keys(style) as (keyof EdgeStyle)[];
  const changes = board.doc.edges.filter((e) => wanted.has(e.id) && keys.some((key) => (style[key] ?? "") !== (e[key] ?? ""))).map((e): BoardChange => ({ kind: "edge", id: e.id, ...style }));
  if (changes.length > 0) void board.commit(changes);
}

/** How a connection is drawn: straight, curved or elbowed, and dashed. */
export function restyleLine(board: BoardController, id: string, style: { line?: LineStyle | ""; dash?: boolean }): void {
  const edge = board.doc.edges.find((e) => e.id === id);
  if (!edge) return;
  const sameLine = style.line === undefined || (style.line || undefined) === edge.line;
  const sameDash = style.dash === undefined || style.dash === Boolean(edge.dash);
  if (!sameLine || !sameDash) void board.commit([{ kind: "line", id, ...style }]);
}

export type LayoutKind = Alignment | Axis | "tidy" | "cluster" | "mindmap";

/** Lays out the selection, or the whole board when nothing is selected. */
export function layout(board: BoardController, kind: LayoutKind, whole = false): void {
  const ids = new Set(whole ? [] : selectedIds(board));
  const all = board.doc.nodes;
  const chosen = ids.size ? all.filter((n) => ids.has(n.id)) : all;
  const notes = board.deps.notes();
  const tagsOf = (path: string) => noteAt(notes, path)?.tags ?? [];
  const changes =
    kind === "mindmap"
      ? mindMap(all, board.doc.edges, chosen)
      : kind === "tidy"
        ? tidy(all, chosen)
        : kind === "cluster"
          ? clusterByTag(chosen, tagsOf)
          : kind === "horizontal" || kind === "vertical"
            ? distribute(all, chosen, kind)
            : align(all, chosen, kind);
  board.store.setState({ menu: null });
  if (changes.length === 0) {
    const why = { mindmap: "Connect some cards or stickies to lay them out as a mind map", cluster: "Select some cards for notes to cluster" } as Partial<Record<LayoutKind, string>>;
    return board.deps.toast(why[kind] ?? "Select more things to lay out");
  }
  void board.commit(changes);
}
