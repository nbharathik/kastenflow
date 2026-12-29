// The board worked on with the keys alone: which thing they are on (the
// cursor), choosing with Tab and the arrows, moving and sizing, connecting
// one thing to another, going along its connections, and writing one sticky
// after the other. What is chosen is the board's selection, so everything
// else that acts on a selection works with it.

import { say } from "../../../../lib/say";
import type { BoardChange, BoardNode } from "../../../../lib/vault/types";
import { isPagePath } from "../../../../lib/vault/note-name";
import { usePeek } from "../../../peek/store";
import { useWorkspace } from "../../../workspace/store";
import { homes, keyRect, nearest, nearestTo, nextSpot, readingOrder, type Direction } from "../model/by-keys";
import { describeEdge, describeNode, nameOf } from "../model/describe";
import { shownRect } from "../model/geometry";
import { parentOf } from "../model/mind-map";
import type { Point } from "../model/placement";
import type { BoardController } from "./controller";
import { connect, nudge, putText, removeSelection, setText } from "./gestures";
import { addChild, openBeside } from "./making";
import { select, selectedEdges, selectedNodes, type BoardState } from "./store";

/** The dots of the board are this far apart; a key moves by one of them, or by five. */
const DOT = 22;

/** What the keys can go to: everything that no folded section hides. */
const reachable = (state: BoardState): BoardNode[] => readingOrder(state.doc.nodes).filter((n) => !state.hidden.has(n.id));

/** The thing the keys are on: where they went last while it is still chosen (or one of its connections is), else what was chosen last. */
export function cursorOf(state: BoardState): string | null {
  const chosen = selectedNodes(state);
  const { cursor } = state;
  if (cursor && state.doc.nodes.some((n) => n.id === cursor) && (chosen.some((n) => n.id === cursor) || (chosen.length === 0 && selectedEdges(state).some((e) => e.source === cursor || e.target === cursor)))) return cursor;
  return chosen.at(-1)?.id ?? null;
}

export function goTo(board: BoardController, id: string, chosen: Iterable<string> = [id]): void {
  select(board.store, chosen);
  board.store.setState({ cursor: id, byKeys: true, resume: null });
}

/** Delete: nothing is chosen then, so that a second press takes nothing else, but Tab goes on from the same place. */
export function removeByKeys(board: BoardController): void {
  const state = board.store.getState();
  const all = reachable(state);
  const chosen = new Set(selectedNodes(state).map((n) => n.id));
  if (chosen.size === 0) {
    // A connection: back to the thing it was reached from.
    const from = cursorOf(state);
    removeSelection(board);
    if (from) goTo(board, from);
    return;
  }
  const first = all.findIndex((n) => chosen.has(n.id));
  removeSelection(board);
  board.store.setState({ resume: all[first - 1]?.id ?? null, byKeys: true });
}

/** Tab: the next thing as the board is read, or the one before. False past the last one, where the focus goes on to the tools. */
export function chooseNext(board: BoardController, step: 1 | -1): boolean {
  const state = board.store.getState();
  const all = reachable(state);
  const now = cursorOf(state);
  // Backwards from a board with nothing chosen leaves it.
  if (!now && step < 0) return false;
  // After something was deleted it goes on from there.
  const from = now ?? state.resume;
  const next = all[from ? all.findIndex((n) => n.id === from) + step : 0];
  if (!next) return false;
  goTo(board, next.id);
  return true;
}

/** An arrow: the nearest thing that way; with nothing chosen, the one nearest to the middle of the view. */
export function chooseToward(board: BoardController, dir: Direction, middle: Point, extend = false): void {
  const state = board.store.getState();
  const all = reachable(state);
  const now = cursorOf(state);
  const from = now ? board.node(now) : undefined;
  if (!from) {
    const first = nearestTo(all, middle);
    if (first) goTo(board, first.id);
    return;
  }
  const next = nearest(all, keyRect(from), dir, new Set([from.id]));
  if (!next) return void board.store.setState({ cursor: from.id, byKeys: true });
  if (!extend) return goTo(board, next.id);
  const chosen = new Set(selectedNodes(state).map((n) => n.id));
  // Back onto what is chosen already lets go of the one left.
  if (chosen.has(next.id)) chosen.delete(from.id);
  else chosen.add(next.id);
  goTo(board, next.id, chosen);
  say(chosen.size === 1 ? "1 thing chosen" : `${chosen.size} things chosen`, { about: "board-chosen" });
}

const STEPS: Record<Direction, [number, number]> = { left: [-1, 0], right: [1, 0], up: [0, -1], down: [0, 1] };

/** Alt and an arrow: what is chosen moves by a dot, or by five. */
export function moveByKeys(board: BoardController, dir: Direction, far: boolean): void {
  const state = board.store.getState();
  const id = cursorOf(state);
  const before = id ? homes(board.doc.nodes).get(id) : undefined;
  const [dx, dy] = STEPS[dir];
  const step = far ? 5 * DOT : DOT;
  board.store.setState({ cursor: id, byKeys: true });
  nudge(board, dx * step, dy * step);
  const after = id ? homes(board.doc.nodes).get(id) : undefined;
  const section = after !== before ? board.node(after ?? "") : undefined;
  const place = after === before ? "" : section ? `, into the section ${section.label?.trim() || "without a name"}` : ", out of the section";
  say(`Moved ${dir}${place}`, { about: "board-move" });
}

/** The smallest a thing gets by the keys. */
const LEAST = { width: 80, height: 44 };

/** Wider, narrower, taller or shorter by a dot: each chosen thing from its top left corner. */
export function sizeByKeys(board: BoardController, dw: number, dh: number): void {
  const nodes = selectedNodes(board.store.getState()).map((n) => board.node(n.id)).filter((n): n is BoardNode => Boolean(n) && !n!.draw);
  const changes = nodes.flatMap((node): BoardChange[] => {
    // A card with only its title, and a folded section, keep the height that the file has for them.
    const flat = shownRect(node).height !== node.height;
    const width = Math.max(Math.min(LEAST.width, node.width), node.width + dw * DOT);
    const height = flat ? node.height : Math.max(Math.min(LEAST.height, node.height), node.height + dh * DOT);
    return width === node.width && height === node.height ? [] : [{ kind: "place", id: node.id, x: node.x, y: node.y, width, height }];
  });
  if (changes.length === 0) return;
  void board.commit(changes, { group: `size:${nodes.map((n) => n.id).join(",")}`, within: 1000 });
  const one = changes.length === 1 && changes[0]!.kind === "place" ? changes[0]! : null;
  say(one ? `${one.width} wide, ${one.height} high` : `${changes.length} things ${dw + dh > 0 ? "larger" : "smaller"}`, { about: "board-move" });
}

/** Starts a connection from the thing the keys are on: the arrows then choose the other end. */
export function startLink(board: BoardController, id = cursorOf(board.store.getState())): void {
  const from = id ? board.node(id) : undefined;
  if (!from) return board.deps.toast("Choose something to connect first");
  select(board.store, [from.id]);
  board.store.setState({ cursor: from.id, byKeys: true, link: { from: from.id, to: null } });
  say(`Connecting ${nameOf(from)}. The arrows choose the other end, Enter connects, Escape gives up`);
}

/** The other end of the connection being made, nearest that way or next as the board is read. */
export function moveLink(board: BoardController, way: Direction | 1 | -1): void {
  const state = board.store.getState();
  const { link } = state;
  if (!link) return;
  const all = reachable(state).filter((n) => n.id !== link.from);
  const now = board.node(link.to ?? link.from);
  if (!now) return;
  let to: BoardNode | null | undefined;
  if (typeof way === "string") to = nearest(all, keyRect(now), way, new Set([link.from, now.id]));
  else {
    const at = all.findIndex((n) => n.id === link.to);
    to = all[at < 0 ? (way > 0 ? 0 : all.length - 1) : (at + way + all.length) % all.length];
  }
  if (to) board.store.setState({ link: { ...link, to: to.id } });
}

/** Enter connects the two ends and stays on the first, to connect it to more. */
export function finishLink(board: BoardController): void {
  const { link } = board.store.getState();
  const from = link && board.node(link.from);
  const to = link?.to ? board.node(link.to) : undefined;
  if (!from || !to) return say("Choose the other end with the arrows");
  board.store.setState({ link: null });
  joinTwo(board, from, to);
}

/** Connects two things, unless they are already. */
function joinTwo(board: BoardController, from: BoardNode, to: BoardNode): void {
  if (board.doc.edges.some((e) => (e.from === from.id && e.to === to.id) || (e.from === to.id && e.to === from.id))) return say("They are connected already");
  connect(board, from.id, to.id);
  say(`Connected ${nameOf(from)} to ${nameOf(to)}`);
}

/** Picks the other end by its name (FindOnBoard), for what is far away or out of view. */
export function joinByName(board: BoardController, id = cursorOf(board.store.getState())): void {
  if (!id || !board.node(id)) return board.deps.toast("Choose something to connect first");
  board.store.setState({ link: null, menu: null, joining: id });
}

/** The other end was picked: the two are connected, and the keys stay on the first. */
export function joinTo(board: BoardController, id: string): void {
  const from = board.node(board.store.getState().joining ?? "");
  const to = board.node(id);
  board.store.setState({ joining: null });
  if (!from || !to) return;
  goTo(board, from.id);
  joinTwo(board, from, to);
}

export function dropLink(board: BoardController): void {
  if (!board.store.getState().link) return;
  board.store.setState({ link: null });
  say("Not connected");
}

/** Goes along the connections of the thing the keys are on, one at a time; Enter then writes a label and Delete takes it away. */
export function nextConnection(board: BoardController): void {
  const state = board.store.getState();
  const id = cursorOf(state);
  if (!id) return;
  const own = state.edges.filter((e) => !e.hidden && (e.source === id || e.target === id));
  if (own.length === 0) return say("No connections");
  const next = own[(own.findIndex((e) => e.selected) + 1) % own.length]!;
  select(board.store, [], [next.id]);
  board.store.setState({ cursor: id, byKeys: true });
  say(describeEdge(next.data!.edge, board.doc.nodes), { about: "board-chosen" });
}

/** Escape on a connection goes back to the thing it was reached from. */
export function backToThing(board: BoardController): boolean {
  const state = board.store.getState();
  const id = cursorOf(state);
  if (!id || selectedNodes(state).length > 0) return false;
  goTo(board, id);
  say(describeNode(board.node(id)!, board.doc.nodes, board.doc.edges), { about: "board-chosen" });
  return true;
}

/** Space: opens a page beside the board, and closes it when it is there. */
export function toggleBeside(board: BoardController): void {
  const id = cursorOf(board.store.getState());
  const node = id ? board.node(id) : undefined;
  if (!node?.file || node.missing || !isPagePath(node.file)) return;
  const { peek, close } = usePeek.getState();
  const { stack, stackOpen, closeInStack } = useWorkspace.getState();
  if (peek?.mode === "side" && peek.path === node.file) return close();
  if (stackOpen && stack[0] === node.file) closeInStack(node.file);
  else openBeside(board, node.file);
}

/** A field that is not there by then is not coming. */
const FIELD_WITHIN_MS = 1500;

/** A thing whose field is waited for, with the letters typed for it when another one was begun before it came. */
interface Awaited {
  timer?: ReturnType<typeof setTimeout>;
  made?: string;
  over?: string;
}
const waiting = new WeakMap<BoardController, Awaited>();

/** Letters that no field took: onto the thing they were typed for, or on a sticky of their own when it was not made. */
function putAhead(board: BoardController, id: string | undefined, typed: string): void {
  if (!typed.trim()) return;
  const node = id === undefined ? undefined : board.node(id);
  if (node && node.kind !== "file") return putText(board, node.id, `${node.kind === "group" ? "" : (node.text ?? "")}${typed}`);
  const view = board.view();
  const at = view ? { x: view.x + view.width / 2, y: view.y + view.height / 2 } : { x: 0, y: 0 };
  void board.commit([{ kind: "sticky", text: typed, x: Math.round(at.x), y: Math.round(at.y) }]);
}

/** Makes a thing to write in, and keeps what is typed before its field is there: a quick writer never waits for the board. */
export async function writeIn(board: BoardController, make: () => Promise<string | null>, within = FIELD_WITHIN_MS): Promise<void> {
  const before = waiting.get(board);
  const { ahead } = board.store.getState();
  if (before && ahead !== null) {
    // Begun before the field of the last one came: its letters are its own.
    clearTimeout(before.timer);
    before.over = ahead;
    if (before.made !== undefined) putAhead(board, before.made, ahead);
  }
  const mine: Awaited = {};
  waiting.set(board, mine);
  board.store.setState({ ahead: "" });
  const made = await make().catch(() => null);
  if (waiting.get(board) !== mine) return putAhead(board, made ?? undefined, mine.over ?? "");
  if (made) mine.made = made;
  const give = () => {
    const typed = board.store.getState().ahead;
    waiting.delete(board);
    board.store.setState({ ahead: null });
    putAhead(board, made ?? undefined, typed ?? "");
  };
  if (!made) return give();
  // Its field never came (another view was opened): the letters are the board's keys again.
  mine.timer = setTimeout(give, within);
}

/** What was typed ahead, for the field that takes it over. */
export function takeAhead(board: BoardController): string {
  const { ahead } = board.store.getState();
  clearTimeout(waiting.get(board)?.timer);
  waiting.delete(board);
  if (ahead !== null) board.store.setState({ ahead: null });
  return ahead ?? "";
}

/** The next sticky, to write in at once: beside this one and in its colour, or, in a mind map, under the same parent. One step to undo. */
export async function addNext(board: BoardController, id: string): Promise<string | null> {
  const parent = parentOf(board.doc.nodes, board.doc.edges, id);
  if (parent) return addChild(board, parent);
  const node = board.node(id);
  if (!node || node.kind === "group") return null;
  const group = `next:${id}:${Date.now()}`;
  const made = (await board.commit([{ kind: "sticky", text: "", ...nextSpot(board.doc.nodes, node) }], { group }))?.made[0];
  if (!made) return null;
  if (node.kind === "text" && node.color) await board.commit([{ kind: "color", ids: [made], color: node.color }], { group });
  goTo(board, made);
  board.store.setState({ editing: made, nextSticky: { id: made, after: id, group } });
  return made;
}

/** The field of a sticky is left. One that was only made to go on writing, and got no words, goes again. */
export function leaveSticky(board: BoardController, id: string, typed: string): void {
  const { nextSticky } = board.store.getState();
  setText(board, id, typed);
  if (nextSticky?.id !== id) return;
  board.store.setState({ nextSticky: null });
  if (typed.trim() || !board.history.isLast(nextSticky.group)) return;
  void board.undo().then(() => {
    if (!board.node(id) && board.node(nextSticky.after) && selectedNodes(board.store.getState()).length === 0) goTo(board, nextSticky.after);
  });
}
