// Making new things on a board: cards for new or existing notes, stickies,
// sections, link cards and nested boards. Each lands near where it was
// asked for, is selected, and waits to be written in when it has text. Asked
// for at a point (a double click, a drop), it lands exactly there; from a menu,
// a key or the strip of tools it takes the nearest place that is free.

import type { ShapeKind } from "../../../../lib/vault/types";
import { editDiagram } from "../../../diagrams/host-store";
import { usePeek } from "../../../peek/store";
import type { OpenHow } from "../../../workspace/store";
import { CARD, STICKY, bounds, shownRect } from "../model/geometry";
import { shapeSize, toStroke } from "../nodes/outlines";
import { childSpot } from "../model/mind-map";
import { centredAt, dropGrid, freeSpot, obstacles, type Point } from "../model/placement";
import type { BoardController } from "./controller";
import { besideNewCard } from "./fresh-card";
import { EXPANDED, webAddress } from "./gestures";
import { select } from "./store";
import { setTool, shapeOfTool } from "./tools";
import { isPagePath } from "../../../../lib/vault/note-name";

/** A new, empty section. */
const SECTION = { width: 640, height: 400 } as const;

/** The project a board belongs to: the folder of `projects/<p>/boards/…`. */
export function projectOf(path: string): string | null {
  const parts = path.split("/");
  return parts[0] === "projects" && parts[2] === "boards" && parts[1] ? parts[1] : null;
}

/** `exact`: right where it was asked for, also on top of something. */
export interface Placing {
  exact?: boolean;
}

/** The corner for something of `size` centred on `at`, or beside it where it covers nothing. */
function spotFor(board: BoardController, at: Point, size: { width: number; height: number }, { exact }: Placing): Point {
  const corner = centredAt(at, size);
  return exact ? corner : freeSpot(obstacles(board.doc.nodes), { ...corner, ...size }, board.view());
}

/** A new card for a new note, expanded and ready to type in: around `at`, or
 * with its corner there when that is exact. The note goes in the board's
 * project's cards, else in the inbox. */
export async function newCard(board: BoardController, at: Point, placing: Placing = {}): Promise<string | null> {
  const note = await board.deps.create({ kind: "card", title: "", project: projectOf(board.path) });
  if (!note) return null;
  const spot = placing.exact ? { x: Math.round(at.x), y: Math.round(at.y) } : spotFor(board, at, EXPANDED, placing);
  // Two batches (the second needs the card's id), undone as one.
  // By the note, not its path: the next new note may get the path this one had before it was named.
  const group = `new:${note.meta.id}:${Date.now()}`;
  const first = await board.commit([{ kind: "card", path: note.meta.path, x: spot.x, y: spot.y }], { group, beside: besideNewCard(board, note) });
  const id = first?.made[0];
  if (!id) return null;
  await board.commit([{ kind: "card_size", id, size: "expanded" }, { kind: "place", id, x: spot.x, y: spot.y, ...EXPANDED }], { group });
  select(board.store, [id]);
  board.store.setState({ focusCard: { id, at: "title" }, fresh: { id, note, group } });
  return id;
}

export async function addSticky(board: BoardController, at: Point, placing: Placing = {}): Promise<string | null> {
  const spot = spotFor(board, at, STICKY, placing);
  const applied = await board.commit([{ kind: "sticky", text: "", x: spot.x, y: spot.y }]);
  const id = applied?.made[0];
  if (!id) return null;
  select(board.store, [id]);
  board.store.setState({ editing: id });
  return id;
}

/** Tab while writing: a new sticky joined to `parent`, right of it and
 * below its other children, to write in at once. One step to undo. */
export async function addChild(board: BoardController, parent: string): Promise<string | null> {
  const node = board.node(parent);
  if (!node || node.kind === "group") return null;
  const spot = childSpot(board.doc.nodes, board.doc.edges, parent);
  const group = `child:${parent}:${Date.now()}`;
  const made = await board.commit([{ kind: "sticky", text: "", x: spot.x, y: spot.y }], { group });
  const id = made?.made[0];
  if (!id) return null;
  await board.commit([{ kind: "connect", from: parent, to: id, fromSide: "right", toSide: "left" }], { group });
  select(board.store, [id]);
  board.store.setState({ editing: id });
  return id;
}

/** A connection let go of on empty board: a new sticky there, joined to `from`, to write in at once. One step to undo. */
export async function addJoined(board: BoardController, from: string, at: Point): Promise<string | null> {
  if (!board.node(from)) return null;
  const spot = centredAt(at, STICKY);
  const group = `join:${from}:${Date.now()}`;
  const made = await board.commit([{ kind: "sticky", text: "", x: spot.x, y: spot.y }], { group });
  const id = made?.made[0];
  if (!id) return null;
  await board.commit([{ kind: "connect", from, to: id }], { group });
  select(board.store, [id]);
  board.store.setState({ editing: id });
  return id;
}

/** A shape in `box`, selected and ready for its label. */
export async function addShape(board: BoardController, kind: ShapeKind, box: { x: number; y: number; width: number; height: number }): Promise<string | null> {
  const rounded = { x: Math.round(box.x), y: Math.round(box.y), width: Math.max(1, Math.round(box.width)), height: Math.max(1, Math.round(box.height)) };
  const applied = await board.commit([{ kind: "shape", shape: kind, text: "", ...rounded }]);
  const id = applied?.made[0];
  if (!id) return null;
  select(board.store, [id]);
  board.store.setState({ editing: id });
  return id;
}

/** The shape its tool is out for, near the middle of what is in view: for a board without a mouse. */
export function placeShape(board: BoardController, at: Point): Promise<string | null> {
  const kind = shapeOfTool(board.store.getState().tool);
  if (!kind) return Promise.resolve(null);
  const size = shapeSize(kind);
  const spot = spotFor(board, at, size, {});
  setTool(board, "select");
  return addShape(board, kind, { ...spot, ...size });
}

/** A line drawn through `points` (board units) with the board's pen. */
export async function addDrawing(board: BoardController, points: readonly Point[]): Promise<string | null> {
  const { pen } = board.store.getState();
  const stroke = toStroke(points, pen.size);
  if (!stroke) return null;
  const applied = await board.commit([{ kind: "draw", ...stroke, size: pen.size, ...(pen.color ? { color: pen.color } : {}) }]);
  return applied?.made[0] ?? null;
}

export async function addSection(board: BoardController, at: Point, { exact }: Placing = {}): Promise<string | null> {
  const corner = centredAt(at, SECTION);
  // Over another section or a card it would take that in.
  const spot = exact ? corner : freeSpot(board.doc.nodes.map(shownRect), { ...corner, ...SECTION }, board.view());
  const applied = await board.commit([{ kind: "section", label: "Section", x: spot.x, y: spot.y, ...SECTION }]);
  const id = applied?.made[0];
  if (!id) return null;
  select(board.store, [id]);
  board.store.setState({ editing: id });
  return id;
}

export async function addLink(board: BoardController, url: string, at: Point): Promise<string | null> {
  const address = webAddress(url);
  const spot = spotFor(board, at, CARD, {});
  const applied = await board.commit([{ kind: "link", url: address, x: spot.x, y: spot.y }]);
  const id = applied?.made[0];
  if (id) show(board, [id]);
  return id ?? null;
}

/** Selects what was added, and has the board move to it when it is out of view. */
function show(board: BoardController, ids: string[]): void {
  select(board.store, ids);
  board.store.setState({ reveal: ids[0] ?? null });
}

/** Cards for notes (or boards) centred on `at`, several in a small grid.
 * Notes already on the board keep their card where it is; all of them end
 * up selected. */
export async function addNotes(board: BoardController, paths: readonly string[], at: Point, { exact }: Placing = {}): Promise<string[]> {
  const known = new Set(board.deps.notes().map((n) => n.path));
  const wanted = [...new Set(paths)].filter((p) => p !== board.path && (known.has(p) || p.endsWith(".canvas") || p.endsWith(".drawio")));
  if (wanted.length === 0) return [];
  const grid = dropGrid(at, wanted.length);
  const around = bounds(grid.map((corner) => ({ ...corner, ...CARD })))!;
  const free = exact ? around : freeSpot(obstacles(board.doc.nodes), around, board.view());
  const corners = grid.map((corner) => ({ x: corner.x + free.x - around.x, y: corner.y + free.y - around.y }));
  const applied = await board.commit(wanted.map((path, i) => ({ kind: "card", path, x: corners[i]!.x, y: corners[i]!.y })));
  const ids = applied?.made ?? [];
  if (ids.length) show(board, ids);
  return ids;
}

/** A new board in this board's project, shown here as a nested board. */
export async function addNewBoard(board: BoardController, title: string, at: Point): Promise<string | null> {
  try {
    const path = await board.deps.client.createBoard(title, projectOf(board.path));
    const [id] = await addNotes(board, [path], at);
    return id ?? null;
  } catch (err) {
    board.deps.toast(err instanceof Error ? err.message : String(err), "failed");
    return null;
  }
}

/** Opens what a file card shows: a note where asked (the side stack by
 * default), a nested board in this tab unless asked otherwise, a diagram in
 * the editor over the board unless a tab or a split was asked for, a PDF in
 * the reader beside the board. */
export function openFile(board: BoardController, file: string, how: OpenHow): void {
  if (file.endsWith(".drawio")) {
    if (how === "here" || how === "stack") editDiagram(file);
    else board.deps.open(file, how);
    return;
  }
  if (file.endsWith(".canvas")) {
    if (how === "here" || how === "stack") board.deps.enter(file);
    else board.deps.open(file, how);
    return;
  }
  if (isPagePath(file)) board.deps.open(file, how === "here" ? "stack" : how);
  else if (/^sources\/.+\.pdf$/i.test(file)) board.deps.open(file, how === "here" || how === "stack" ? "right" : how);
}

/** Opens a card's page beside the board: in the side peek, or on the side
 * stack when the peek is what shows this board. */
export function openBeside(board: BoardController, file: string): void {
  if (!isPagePath(file)) return openFile(board, file, "here");
  board.deps.open(file, usePeek.getState().peek?.path === board.path ? "stack" : "peek-side");
}
