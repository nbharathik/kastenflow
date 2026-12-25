// The board's keys, while the board has the focus (keys typed into a card,
// a sticky or a field are theirs). Handled keys stop there, so the app's
// own shortcuts (Ctrl+K, Ctrl+W, Alt+← with nothing chosen) keep working
// everywhere else. Tab and the arrows choose, Alt+arrows move and
// Ctrl+Alt+arrows size what is chosen, Enter writes in it, Space opens it
// beside, Escape lets go one step at a time (state/by-keys.ts). Ctrl+Enter
// makes the next sticky, Ctrl+Shift+Enter one joined to this. Single keys
// make things (C card, S sticky, G section), connect (K), turn stickies into
// notes (N) and change the view (F fit, + and − zoom); 1 to 9 colour the selection (0 takes the colour off) and \ is focus mode: all of
// these are off when Settings turns single letters off. Mod+D duplicates
// (copy, cut and paste come as events of their own, useClipboard); ? lists
// them all (the sheet of all keys).

import { useReactFlow, type XYPosition } from "@xyflow/react";
import { useRef, type KeyboardEvent } from "react";

import { usePeek } from "../../../peek/store";
import { motionMs } from "../../../../lib/motion";
import { say } from "../../../../lib/say";
import { isMac } from "../../../shortcuts/keymap";
import { usePrefs } from "../../../workspace/prefs";
import { colorForKey } from "../colors";
import { FIT } from "../fit";
import { duplicateSelection } from "../state/clipboard";
import { makeTodos, stickiesOf, turnOver } from "../state/convert";
import type { Direction } from "../model/by-keys";
import { addNext, backToThing, chooseNext, chooseToward, cursorOf, dropLink, finishLink, moveByKeys, moveLink, nextConnection, removeByKeys, sizeByKeys, startLink, toggleBeside, writeIn } from "../state/by-keys";
import type { BoardController } from "../state/controller";
import { restyleEdge, setCardSize, setColor, stackNodes, wrapInSection } from "../state/gestures";
import { addChild, addShape, addSticky, newCard, openFile } from "../state/making";
import { select, selectedEdges, selectedNodes } from "../state/store";
import { present } from "../state/present";
import { setFocus } from "../state/focus";
import { setTool, shapeOfTool, type Tool } from "../state/tools";
import { shapeBox } from "./usePointerTools";
import { menuFromKeys } from "./useRightClick";

/** What the keys ask of the canvas around the board. */
export interface CanvasKeys {
  /** The middle of what is in view, on the board. */
  centre(): XYPosition;
  toggleMinimap(): void;
  /** Opens the sheet of all keys, the board's first. */
  help(): void;
  /** Opens Find on this board. */
  find(): void;
}

/** Colours what is selected: nodes, else connections. False when nothing is. */
function colourSelection(board: BoardController, color: string | null): boolean {
  const state = board.store.getState();
  const nodes = selectedNodes(state);
  if (nodes.length > 0) {
    setColor(board, nodes.map((n) => n.id), color);
    return true;
  }
  const edges = selectedEdges(state);
  for (const edge of edges) restyleEdge(board, edge.id, { color: color ?? "" });
  return edges.length > 0;
}

/** How far the arrow keys move the view, in screen pixels. */
const PAN_STEP = 120;

export function editable(target: EventTarget | null): boolean {
  const el = target as HTMLElement | null;
  return Boolean(el && (el.isContentEditable || el.tagName === "INPUT" || el.tagName === "TEXTAREA" || el.tagName === "SELECT" || el.closest?.(".kasten-card-page")));
}

const ARROWS: Record<string, [Direction, number, number]> = { ArrowLeft: ["left", -1, 0], ArrowRight: ["right", 1, 0], ArrowUp: ["up", 0, -1], ArrowDown: ["down", 0, 1] };

/** A note's editor may have to be loaded first. */
const CARD_WITHIN_MS = 4000;

/** Moves the focus into a bar of this board; false when it is not there. */
function focusIn(root: EventTarget, selector: string): boolean {
  const target = (root as HTMLElement).querySelector<HTMLElement>(selector);
  target?.focus({ preventScroll: true });
  return target !== null;
}

/** Enter on the selection: write in a card, sticky, shape, section, link or
 * a connection's label, go into a nested board. Several cards open beside. */
export function enterSelection(board: BoardController): void {
  const state = board.store.getState();
  const chosen = selectedNodes(state);
  if (chosen.length === 0) {
    const edge = selectedEdges(state)[0];
    if (edge) board.store.setState({ editing: edge.id });
    return;
  }
  if (chosen.length > 1) {
    for (const node of chosen.reverse()) if (node.type === "card" && node.data.node.file) openFile(board, node.data.node.file, "stack");
    return;
  }
  const node = chosen[0]!;
  const file = node.data.node.file;
  if (node.type === "card" && file && !node.data.node.missing) {
    // What is typed before the note's text is there goes into it.
    return void writeIn(
      board,
      async () => {
        if (node.data.node.size !== "expanded") setCardSize(board, [node.id], "expanded");
        board.store.setState({ focusCard: { id: node.id, at: "end" } });
        return node.id;
      },
      CARD_WITHIN_MS,
    );
  }
  if (node.type === "board" && file) return board.deps.enter(file);
  if (node.type === "diagram" && file && !node.data.node.missing) return openFile(board, file, "here");
  if (node.type === "sticky" || node.type === "shape" || node.type === "section" || node.type === "link") board.store.setState({ editing: node.id });
}

/** Whether a side peek stands beside the board, showing something else than it. */
const beside = (board: BoardController) => {
  const { peek } = usePeek.getState();
  return peek?.mode === "side" && peek.path !== board.path;
};

/** The tools' keys: tldraw's where the board's own keys allow. */
const TOOL_KEYS: Record<string, Tool> = {
  v: "select",
  h: "hand",
  d: "draw",
  x: "erase",
  r: "shape:rect",
  o: "shape:ellipse",
  l: "connect",
};

/** A character typed with AltGr, or with Option on a Mac: many keyboards have [ ] and \ only there. */
function typesWithAlt(event: KeyboardEvent): boolean {
  return event.key.length === 1 && (event.getModifierState("AltGraph") || (isMac() && event.altKey && !event.ctrlKey && !event.metaKey));
}

/** The figure of a key. A French keyboard has them with Shift, and signs without. */
const figureOf = (event: KeyboardEvent, key: string) => (event.shiftKey || typesWithAlt(event) || /^[0-9\-_=+]$/.test(key) ? key : (/^Digit([0-9])$/.exec(event.code)?.[1] ?? key));

/** What a press inside a bar or on a button means there, and never on the board. */
const OF_A_BUTTON = new Set(["Tab", "Enter", " ", ...Object.keys(ARROWS)]);

export function useBoardKeys(board: BoardController, canvas: CanvasKeys) {
  const flow = useReactFlow();
  /** Space is down, and nothing was dragged with it so far. */
  const tapping = useRef(false);
  /** Escape was pressed with nothing chosen: the next Tab leaves the board. */
  const leaving = useRef(false);

  /** A connection is being made: true when the key was for it. */
  const linkKey = (key: string, shift: boolean): boolean => {
    if (ARROWS[key]) moveLink(board, ARROWS[key]![0]);
    else if (key === "Tab") moveLink(board, shift ? -1 : 1);
    else if (key === "Enter") finishLink(board);
    else if (key === "Escape") dropLink(board);
    else if (key === "Shift" || key === "Control" || key === "Alt" || key === "Meta") return true;
    else return dropLink(board), false;
    return true;
  };

  /** Typed before the field it is meant for is there. */
  const typedAhead = (event: KeyboardEvent): boolean => {
    const { ahead } = board.store.getState();
    if (ahead === null || (!typesWithAlt(event) && (event.ctrlKey || event.metaKey || event.altKey))) return false;
    if (event.key === "Backspace") board.store.setState({ ahead: ahead.slice(0, -1) });
    else if (event.key.length === 1) board.store.setState({ ahead: ahead + event.key });
    else if (event.key === "Enter") board.store.setState({ ahead: `${ahead}\n` });
    else return false;
    return true;
  };

  /** Letters, figures and signs on their own; false when none of them is a key of the board. */
  const singleKey = (event: KeyboardEvent, key: string): boolean => {
    const state = board.store.getState();
    const chosen = selectedNodes(state);
    const cards = chosen.filter((n) => n.type === "card");
    if (key === "\\" || event.code === "Backslash") setFocus(board, !state.focus);
    else if (colorForKey(figureOf(event, key)) !== undefined && colourSelection(board, colorForKey(figureOf(event, key)) ?? null)) {
      // 1 to 9 pick a colour, 0 takes it off: the same as the dot's panel, without opening it.
    } else if (!event.shiftKey && TOOL_KEYS[key]) setTool(board, TOOL_KEYS[key]!);
    else if (event.shiftKey && event.code === "Digit1") void flow.fitView({ ...FIT, duration: motionMs(240) });
    else if (event.shiftKey && event.code === "Digit0") void flow.zoomTo(1, { duration: motionMs(200) });
    else if (key === "e" && cards.length > 0) setCardSize(board, cards.map((n) => n.id), cards.every((n) => n.data.node.size === "expanded") ? null : "expanded");
    else if (key === "c" && !event.shiftKey) void writeIn(board, () => newCard(board, canvas.centre()));
    else if (key === "s" && !event.shiftKey) void writeIn(board, () => addSticky(board, canvas.centre()));
    else if (key === "k" && !event.shiftKey && cursorOf(state)) startLink(board);
    else if (key === "j" && !event.shiftKey && cursorOf(state)) nextConnection(board);
    else if (key === "g" && !event.shiftKey && chosen.length > 0) void writeIn(board, () => wrapInSection(board, chosen.map((n) => n.id)));
    else if ((key === "]" || key === "[") && chosen.length > 0) stackNodes(board, chosen.map((n) => n.id), key === "]" ? "front" : "back");
    else if (key === "n" && !event.shiftKey && turnOver(board)) {
      // Stickies are notes now, or notes stickies.
    } else if (key === "t" && !event.shiftKey && stickiesOf(board).length > 0) void makeTodos(board);
    else if (key === "f" && !event.shiftKey) void flow.fitView({ ...FIT, duration: motionMs(240) });
    else if (key === "=" || key === "+") void flow.zoomIn({ duration: motionMs(160) });
    else if (key === "-" || key === "_") void flow.zoomOut({ duration: motionMs(160) });
    else if (key === "m" && !event.shiftKey) canvas.toggleMinimap();
    else if (key === "p" && !event.shiftKey) present(board);
    else if (key === "?") canvas.help();
    else if (key === "." && !state.menu) board.store.setState({ menu: menuFromKeys(board, event.currentTarget as HTMLElement, flow.screenToFlowPosition) });
    else return false;
    return true;
  };

  /** The keys with Ctrl or Cmd. */
  const modKey = (event: KeyboardEvent, key: string): boolean => {
    const state = board.store.getState();
    const some = state.nodes.some((n) => n.selected);
    const arrow = ARROWS[key];
    if (event.altKey) {
      if (!arrow || !some) return false;
      sizeByKeys(board, arrow[1], arrow[2]);
    } else if (key === "z") void (event.shiftKey ? board.redo() : board.undo());
    else if (arrow) {
      // The view moves, whatever is chosen.
      const step = event.shiftKey ? PAN_STEP * 4 : PAN_STEP;
      const view = flow.getViewport();
      void flow.setViewport({ x: view.x - arrow[1] * step, y: view.y - arrow[2] * step, zoom: view.zoom }, { duration: motionMs(140) });
    } else if (event.shiftKey) {
      const id = selectedNodes(state).length === 1 ? cursorOf(state) : null;
      if (key !== "Enter" || !id) return false;
      void writeIn(board, () => addChild(board, id));
    } else if (key === "y") void board.redo();
    else if (key === "a") {
      const all = state.nodes.filter((n) => !n.hidden).map((n) => n.id);
      select(board.store, all);
      say(all.length === 1 ? "1 thing chosen" : `${all.length} things chosen`, { about: "board-chosen" });
    } else if (key === "d" && some) void duplicateSelection(board);
    else if (key === "f") canvas.find();
    else if (key === "Enter" && one(state.nodes.filter((n) => n.selected))) next(cursorOf(state)!);
    else return false;
    return true;
  };

  const one = <T,>(list: readonly T[]) => list.length === 1;
  const next = (id: string) => void writeIn(board, () => addNext(board, id));

  /** The arrows and Enter are the pointer's where a shape is to be placed: it goes in the middle of the view. */
  const placeShape = (on: BoardController, at: XYPosition) => {
    const kind = shapeOfTool(on.store.getState().tool)!;
    setTool(on, "select");
    const box = shapeBox(kind, at, at);
    void addShape(on, kind, { ...box, x: Math.round(at.x - box.width / 2), y: Math.round(at.y - box.height / 2) });
  };

  const press = (event: KeyboardEvent, key: string, leave: boolean): boolean => {
    const state = board.store.getState();
    const chosen = selectedNodes(state);
    const any = chosen.length > 0 || state.edges.some((e) => e.selected);
    const typed = typesWithAlt(event);
    if (state.link && !event.ctrlKey && !event.metaKey && !event.altKey && linkKey(key, event.shiftKey)) return true;
    if (!typed && (event.ctrlKey || event.metaKey)) return modKey(event, key);
    const arrow = ARROWS[key];
    // As in other apps with a bar over what is chosen.
    if (event.altKey && key === "F10") return focusIn(event.currentTarget, ".kasten-selbar button");
    if (event.altKey && !typed) {
      // With nothing chosen, Alt and an arrow go back and forward in the app.
      if (!arrow || chosen.length === 0) return false;
      moveByKeys(board, arrow[0], event.shiftKey);
    } else if (key === "Tab") return leave ? !event.shiftKey && focusIn(event.currentTarget, ".kasten-tools button") : chooseNext(board, event.shiftKey ? -1 : 1);
    else if (arrow) {
      if (state.doc.nodes.length === 0) return false;
      chooseToward(board, arrow[0], canvas.centre(), event.shiftKey);
    } else if ((key === "Delete" || key === "Backspace") && any) removeByKeys(board);
    else if (key === "Enter" && shapeOfTool(state.tool)) placeShape(board, canvas.centre());
    else if (key === "Enter" && event.shiftKey && one(chosen)) next(chosen[0]!.id);
    else if (key === "Enter" && any) enterSelection(board);
    else if (key === "Escape") {
      // A page open beside the board closes first.
      if (beside(board)) return false;
      if (state.menu) board.store.setState({ menu: null });
      else if (state.tool !== "select") setTool(board, "select");
      else if (backToThing(board)) return true;
      else if (any) select(board.store, []);
      else if (state.focus) setFocus(board, false);
      else {
        leaving.current = true;
        return false;
      }
    } else return key.length === 1 && key !== " " && usePrefs.getState().singleKeys && singleKey(event, key);
    return true;
  };

  return {
    onKeyDown(event: KeyboardEvent) {
      if (event.defaultPrevented || event.nativeEvent.isComposing || editable(event.target)) return;
      const from = event.target instanceof Element ? event.target : null;
      // The keys of a panel opened from a bar are the panel's, and a button is pressed and left as anywhere.
      if (from?.closest(".kasten-pop") || (OF_A_BUTTON.has(event.key) && from?.closest("button, a, .kasten-toolbar, .kasten-chrome"))) return;
      const key = event.key.length === 1 ? event.key.toLowerCase() : event.key;
      const leave = leaving.current && key === "Tab";
      if (key !== "Shift") leaving.current = false;
      if (key === " " && !event.ctrlKey && !event.metaKey && !event.altKey && board.store.getState().ahead === null) {
        // It goes on to React Flow, which drags the board while Space is held: what a tap does waits until it is let go.
        if (!event.repeat) tapping.current = true;
        event.preventDefault();
        return;
      }
      if (!typedAhead(event) && !press(event, key, leave)) return;
      event.preventDefault();
      event.stopPropagation();
    },
    onKeyUp(event: KeyboardEvent) {
      if (event.key !== " " || !tapping.current) return;
      tapping.current = false;
      if (!editable(event.target)) toggleBeside(board);
    },
    /** A press of the pointer: Space is held to drag, and the choosing is the pointer's again. */
    onPointerDown() {
      tapping.current = false;
      const { byKeys, link } = board.store.getState();
      if (byKeys || link) board.store.setState({ byKeys: false, link: null });
    },
  };
}
