// Palette commands for the whiteboard in front, and for how boards look. The
// board's tools are keys on the board itself and its menus; these are the
// actions that are not (focus mode, presenting, the outline) and the switches
// that Settings → Whiteboards holds (the palette's own "Settings: Whiteboards"
// opens that group). The palette is on the start-up path and the board is not,
// so what a command does is loaded when it runs.

import type { Command } from "../workspace/overlays/commands";
import { useBoardPrefs } from "./board-prefs";
import { boardInFront } from "./canvas/active";
import type { BoardController } from "./canvas/state/controller";
import { askBoardTitle } from "./rename-request";

const onBoard = () => Boolean(boardInFront());
const prefs = () => useBoardPrefs.getState();

/** Runs `action` on the board in front, loading it first. */
const withBoard = (action: (board: BoardController) => unknown) => () => {
  const board = boardInFront();
  if (board) void action(board);
};

export const BOARD_COMMANDS: Command[] = [
  {
    id: "board-focus",
    label: "Whiteboard: focus mode",
    words: "whiteboard hide bars toolbar chrome minimal quiet distraction free canvas only",
    when: onBoard,
    why: "Open a whiteboard first",
    run: withBoard(async (board) => (await import("./canvas/state/focus")).toggleFocus(board)),
  },
  {
    id: "board-present",
    label: "Whiteboard: present its sections",
    words: "whiteboard slides talk fullscreen show slideshow",
    when: onBoard,
    why: "Open a whiteboard first",
    run: withBoard(async (board) => (await import("./canvas/state/present")).present(board)),
  },
  {
    id: "board-rename",
    label: "Whiteboard: rename…",
    words: "whiteboard title name change",
    when: onBoard,
    why: "Open a whiteboard first",
    run: withBoard((board) => askBoardTitle(board.path, board.title)),
  },
  {
    id: "board-duplicate",
    label: "Whiteboard: duplicate",
    words: "whiteboard copy clone",
    when: onBoard,
    why: "Open a whiteboard first",
    run: withBoard(async (board) => (await import("./actions")).duplicateBoard(board.path, true)),
  },
  {
    id: "board-connect",
    label: "Whiteboard: connect what is chosen to…",
    words: "whiteboard connection line arrow join link",
    when: onBoard,
    why: "Open a whiteboard first",
    run: withBoard(async (board) => (await import("./canvas/state/by-keys")).joinByName(board)),
  },
  {
    id: "board-outline",
    label: "Whiteboard: copy as an outline",
    words: "whiteboard export markdown text clipboard sections list",
    when: onBoard,
    why: "Open a whiteboard first",
    run: withBoard(async (board) => (await import("./canvas/state/export")).copyOutline(board)),
  },
  {
    id: "board-minimap",
    label: "Whiteboards: show or hide the minimap",
    words: "whiteboard map overview corner",
    run: () => prefs().set({ minimap: !prefs().minimap }),
  },
  {
    id: "board-toolbar",
    label: "Whiteboards: always show the toolbar, or let it rest",
    words: "whiteboard tools strip faint quiet fade left",
    run: () => prefs().set({ alwaysToolbar: !prefs().alwaysToolbar }),
  },
  {
    id: "board-double-click",
    label: "Whiteboards: double-click makes a card or a sticky",
    words: "whiteboard empty space switch",
    run: () => prefs().set({ doubleClick: prefs().doubleClick === "card" ? "sticky" : "card" }),
  },
];
